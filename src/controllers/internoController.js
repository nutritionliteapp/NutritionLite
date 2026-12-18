const crypto = require('crypto');
const { sql, poolPromise } = require('../config/db');
const logger = require('../utils/logger');

/**
 * Números agregados para automações do dono (n8n): só contagens, nunca dados pessoais.
 * Protegido pela variável CHAVE_INTERNA (mín. 32 caracteres), enviada no cabeçalho
 * `x-chave-interna`. Sem a variável ou com a chave errada, responde 404 (não revela a rota).
 */
function chaveConfere(recebida) {
  const esperada = process.env.CHAVE_INTERNA || '';
  if (esperada.length < 32 || typeof recebida !== 'string') return false;
  const a = crypto.createHash('sha256').update(recebida).digest();
  const b = crypto.createHash('sha256').update(esperada).digest();
  return crypto.timingSafeEqual(a, b);
}

function exigirChave(req, res, next) {
  if (!chaveConfere(req.get('x-chave-interna'))) {
    return res.status(404).json({ erro: 'Rota não encontrada.' });
  }
  return next();
}

async function opcional(consulta, padrao) {
  try {
    return await consulta();
  } catch (err) {
    if (err && (err.number === 207 || err.number === 208)) return padrao;
    throw err;
  }
}

async function obterNumeros(req, res) {
  let desde = null;
  if (req.query.desde) {
    const d = new Date(String(req.query.desde));
    if (Number.isNaN(d.getTime())) {
      return res.status(400).json({ erro: 'Parâmetro "desde" inválido.' });
    }
    desde = d;
  }

  try {
    const pool = await poolPromise;
    const pedido = pool.request();
    pedido.input('desde', sql.DateTime2, desde || new Date(0));
    const usuarios = await pedido.query(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN email_confirmado = 1 THEN 1 ELSE 0 END) AS confirmados,
             SUM(CASE WHEN data_cadastro >= DATEADD(hour, -24, GETDATE()) THEN 1 ELSE 0 END) AS novos24h,
             SUM(CASE WHEN data_cadastro >= @desde THEN 1 ELSE 0 END) AS novosDesde
      FROM usuarios`);
    const u = usuarios.recordset[0] || {};

    const diario = await opcional(async () => {
      const r = await pool.request().query(`
        SELECT COUNT(*) AS refeicoes24h, COUNT(DISTINCT usuario_id) AS ativos24h
        FROM diarioRefeicoes
        WHERE criado_em >= DATEADD(hour, -24, SYSUTCDATETIME())`);
      return r.recordset[0] || {};
    }, {});

    return res.json({
      geradoEm: new Date().toISOString(),
      usuarios: {
        total: Number(u.total) || 0,
        confirmados: Number(u.confirmados) || 0,
        novos24h: Number(u.novos24h) || 0,
        novosDesde: desde ? Number(u.novosDesde) || 0 : null,
      },
      diario: {
        refeicoes24h: Number(diario.refeicoes24h) || 0,
        ativos24h: Number(diario.ativos24h) || 0,
      },
    });
  } catch (err) {
    logger.error('Falha ao calcular números internos', { erro: err && err.message });
    return res.status(503).json({ erro: 'Não foi possível calcular os números agora.' });
  }
}

// ---------------------------------------------------------------------------
// Lembretes por e-mail: conta sem confirmar ou parada há 7+ dias.
// Limites: 1 por semana por pessoa, 3 no total, no máximo 50 por rodada.
// ---------------------------------------------------------------------------
const DIAS_PARADO = 7;
const MAX_LEMBRETES = 3;
const LIMITE_RODADA = 50;
const VALIDADE_LINK_LEMBRETE_MS = 24 * 60 * 60 * 1000;

function segredoLembretes() {
  return process.env.JWT_SECRET || '';
}

function tokenParar(id) {
  return crypto.createHmac('sha256', segredoLembretes()).update(`parar-lembretes:${id}`).digest('hex').slice(0, 32);
}

function linkParar(id) {
  const { urlBase } = require('../config/urls');
  return `${urlBase()}/api/interno/parar-lembretes?u=${id}&t=${tokenParar(id)}`;
}

const FILTRO_LIMITES = `
  ISNULL(u.aceita_lembretes, 1) = 1
  AND ISNULL(u.lembretes_enviados, 0) < ${MAX_LEMBRETES}
  AND (u.lembrete_enviado_em IS NULL OR u.lembrete_enviado_em <= DATEADD(day, -${DIAS_PARADO}, SYSUTCDATETIME()))`;

async function marcarEnviado(pool, id) {
  await pool.request().input('id', sql.Int, id).query(`
    UPDATE usuarios
    SET lembrete_enviado_em = SYSUTCDATETIME(), lembretes_enviados = ISNULL(lembretes_enviados, 0) + 1
    WHERE id = @id`);
}

async function enviarLembretes(req, res) {
  const simular = req.query.simular === '1' || req.query.simular === 'true';
  const email = require('../utils/emailService');
  const { generateTokenPair } = require('../utils/security');

  let pool;
  let pendentes;
  let parados;
  try {
    pool = await poolPromise;
    pendentes = (await pool.request().input('limite', sql.Int, LIMITE_RODADA).query(`
      SELECT TOP (@limite) u.id, u.nome, u.email
      FROM usuarios u
      WHERE (u.email_confirmado = 0 OR u.email_confirmado IS NULL)
        AND u.data_cadastro <= DATEADD(day, -${DIAS_PARADO}, GETDATE())
        AND ${FILTRO_LIMITES}
      ORDER BY u.id`)).recordset;

    parados = (await pool.request().input('limite', sql.Int, LIMITE_RODADA).query(`
      SELECT TOP (@limite) u.id, u.nome, u.email, DATEDIFF(day, x.ultimo, GETDATE()) AS dias
      FROM usuarios u
      CROSS APPLY (
        SELECT MAX(v) AS ultimo FROM (VALUES
          (CAST(u.data_cadastro AS DATETIME2)),
          ((SELECT MAX(d.criado_em) FROM diarioRefeicoes d WHERE d.usuario_id = u.id)),
          ((SELECT MAX(CAST(f.data_criacao AS DATETIME2)) FROM fichaAlimentar f WHERE f.usuario_id = u.id))
        ) AS t(v)
      ) x
      WHERE u.email_confirmado = 1
        AND x.ultimo <= DATEADD(day, -${DIAS_PARADO}, GETDATE())
        AND ${FILTRO_LIMITES}
      ORDER BY u.id`)).recordset;
  } catch (err) {
    if (err && (err.number === 207 || err.number === 208)) {
      return res.status(503).json({ erro: 'Falta aplicar a migração 015 (lembretes por e-mail).' });
    }
    logger.error('Falha ao buscar candidatos a lembrete', { erro: err && err.message });
    return res.status(503).json({ erro: 'Não foi possível buscar os candidatos agora.' });
  }

  const resultado = {
    simulado: simular,
    confirmacao: { candidatos: pendentes.length, enviados: 0 },
    volta: { candidatos: parados.length, enviados: 0 },
    falhas: 0,
  };
  if (simular) return res.json(resultado);

  for (const u of pendentes) {
    try {
      const { token, hash } = generateTokenPair();
      await pool.request()
        .input('id', sql.Int, u.id)
        .input('token', sql.VarChar, hash)
        .input('expira', sql.DateTime, new Date(Date.now() + VALIDADE_LINK_LEMBRETE_MS))
        .query(`UPDATE usuarios SET token_confirmacao = @token, token_expira = @expira
                WHERE id = @id AND (email_confirmado = 0 OR email_confirmado IS NULL)`);
      await email.enviarLembreteConfirmacao(u.email, u.nome, token, linkParar(u.id));
      await marcarEnviado(pool, u.id);
      resultado.confirmacao.enviados += 1;
    } catch (err) {
      resultado.falhas += 1;
      logger.error('Falha no lembrete de confirmação', { id: u.id, erro: err && err.message });
    }
  }

  for (const u of parados) {
    try {
      await email.enviarLembreteVolta(u.email, u.nome, Math.max(DIAS_PARADO, Number(u.dias) || DIAS_PARADO), linkParar(u.id));
      await marcarEnviado(pool, u.id);
      resultado.volta.enviados += 1;
    } catch (err) {
      resultado.falhas += 1;
      logger.error('Falha no lembrete de volta', { id: u.id, erro: err && err.message });
    }
  }

  return res.json(resultado);
}

function paginaSimples(titulo, texto) {
  const { escapeHtml } = require('../utils/emailTemplate');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(titulo)}</title></head>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5;color:#1e293b">
<h1 style="font-size:1.4rem">${escapeHtml(titulo)}</h1><p>${escapeHtml(texto)}</p><p><a href="/" style="color:#047857">Voltar ao NutritionLite</a></p></body></html>`;
}

async function pararLembretes(req, res) {
  const id = Number.parseInt(String(req.query.u || ''), 10);
  const t = String(req.query.t || '');
  const esperado = Number.isInteger(id) && id > 0 && segredoLembretes() ? tokenParar(id) : '';
  const valido = esperado && t.length === esperado.length
    && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(esperado));
  if (!valido) {
    return res.status(400).type('html').send(paginaSimples('Link inválido', 'Este link não é válido. Se quiser parar de receber lembretes, responda qualquer e-mail nosso.'));
  }
  try {
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id).query('UPDATE usuarios SET aceita_lembretes = 0 WHERE id = @id');
    return res.type('html').send(paginaSimples('Pronto, sem mais lembretes', 'Você não vai mais receber lembretes por e-mail do NutritionLite. E-mails de senha e de segurança continuam chegando quando você pedir.'));
  } catch (err) {
    logger.error('Falha ao parar lembretes', { id, erro: err && err.message });
    return res.status(503).type('html').send(paginaSimples('Não deu certo agora', 'Tente o link de novo daqui a pouco.'));
  }
}

module.exports = { exigirChave, obterNumeros, chaveConfere, enviarLembretes, pararLembretes, tokenParar };
