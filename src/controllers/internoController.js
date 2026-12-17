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

module.exports = { exigirChave, obterNumeros, chaveConfere };
