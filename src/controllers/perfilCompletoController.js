/**
 * Perfil completo: o que o NutritionLite sabe sobre a pessoa, já calculado (IMC, metas, água, peso até a meta,
 * constância no diário, conquistas) e as preferências alimentares que ela mesma informa.
 * Tudo sempre filtrado pelo usuário do token. Tabelas ainda não migradas só tiram a parte correspondente.
 */
const { sql, poolPromise } = require('../config/db');
const logger = require('../utils/logger');
const { calcularMetas } = require('../services/metasDiarias');
const { hojeBrasilia, ehTabelaAusente } = require('../services/diarioRepo');
const P = require('../services/perfilNutricional');

const MSG_MIGRACAO = 'As preferências alimentares ainda não foram habilitadas neste servidor (falta rodar "npm run migrar").';

/** Tenta a consulta; tabela ou coluna ausente vira o valor padrão (qualquer outro erro sobe). */
async function opcional(fn, padrao) {
  try {
    return await fn();
  } catch (err) {
    if (ehTabelaAusente(err)) return padrao;
    throw err;
  }
}

/** Preferências do usuário já no formato da tela. Sem a tabela: { disponivel:false }. */
async function carregarPreferencias(usuarioId) {
  const pool = await poolPromise;
  try {
    const r = await pool.request().input('id', sql.Int, usuarioId).query(`
      SELECT restricoes, alergias, nao_gosto, refeicoes_dia, cintura_cm
      FROM perfilNutricional WHERE usuario_id = @id
    `);
    return { disponivel: true, ...P.lerPreferencias(r.recordset[0]) };
  } catch (err) {
    if (ehTabelaAusente(err)) return { disponivel: false, ...P.lerPreferencias(null) };
    throw err;
  }
}

const SQL_USUARIO = (extras) => `
  SELECT u.nome, u.email, u.peso, u.altura, u.idade${extras},
         m.peso_alvo, m.foco_principal,
         COALESCE(m.objetivo_atual, f.objetivo) AS objetivo,
         (SELECT COUNT(*) FROM fichaAlimentar WHERE usuario_id = u.id) AS total_fichas
  FROM usuarios u
  LEFT JOIN metasUsuario m ON m.usuario_id = u.id
  OUTER APPLY (SELECT TOP 1 objetivo FROM fichaAlimentar WHERE usuario_id = u.id ORDER BY data_criacao DESC, id DESC) f
  WHERE u.id = @id
`;

const obterCompleto = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const pool = await poolPromise;
    const pedido = () => pool.request().input('id', sql.Int, usuarioId);
    const hoje = hojeBrasilia();

    // sexo, atividade e data de cadastro: a migration 007 pode não ter rodado
    let u;
    try {
      u = (await pedido().query(SQL_USUARIO(', u.sexo, u.nivel_atividade, u.data_cadastro'))).recordset[0];
    } catch (err) {
      if (!ehTabelaAusente(err)) throw err;
      u = (await pedido().query(SQL_USUARIO(''))).recordset[0];
    }
    if (!u) return res.status(404).json({ mensagem: 'Perfil não encontrado.' });

    const porDia = await opcional(
      async () =>
        (
          await pool.request().input('id', sql.Int, usuarioId).input('hoje', sql.VarChar, hoje).query(`
            SELECT CONVERT(VARCHAR(10), data, 23) AS data, SUM(kcal) AS kcal, SUM(proteina) AS proteina, COUNT(*) AS itens
            FROM diarioRefeicoes
            WHERE usuario_id = @id AND data >= DATEADD(DAY, -400, CAST(@hoje AS DATE))
            GROUP BY data
            ORDER BY data
          `)
        ).recordset,
      []
    );
    const pesos = await opcional(
      async () =>
        (
          await pedido().query(`
            SELECT CONVERT(VARCHAR(10), data, 23) AS data, peso
            FROM pesoHistorico WHERE usuario_id = @id ORDER BY data
          `)
        ).recordset,
      []
    );
    const aguaDias = await opcional(
      async () =>
        (
          await pool.request().input('id', sql.Int, usuarioId).input('hoje', sql.VarChar, hoje).query(`
            SELECT COUNT(*) AS dias FROM diarioAgua
            WHERE usuario_id = @id AND copos > 0 AND data >= DATEADD(DAY, -29, CAST(@hoje AS DATE))
          `)
        ).recordset[0] || { dias: 0 },
      { dias: 0 }
    );
    const prefs = await carregarPreferencias(usuarioId);

    const dados = { peso: u.peso, altura: u.altura, idade: u.idade, sexo: u.sexo, nivel_atividade: u.nivel_atividade, objetivo: u.objetivo };
    const atividade = P.resumirAtividade(
      porDia.map((d) => ({ data: d.data, kcal: Number(d.kcal) || 0, proteina: Number(d.proteina) || 0, itens: Number(d.itens) || 0 })),
      hoje
    );
    const pesoAtual = u.peso !== null && u.peso !== undefined ? Number(u.peso) : null;
    const serie = pesos.slice(-90).map((p) => ({ data: p.data, peso: Number(p.peso) }));
    const imc = P.calcularImc(dados);
    const metas = calcularMetas(dados);
    const perfilCompleto = [u.peso, u.altura, u.idade, u.sexo, u.nivel_atividade].every((v) => v !== null && v !== undefined && v !== '');
    const temPreferencias = prefs.disponivel && (prefs.definidas || false);

    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      usuario: { nome: u.nome, email: u.email, membro_desde: u.data_cadastro ? new Date(u.data_cadastro).toISOString().slice(0, 10) : null },
      corpo: {
        peso: pesoAtual,
        altura: u.altura ?? null,
        idade: u.idade ?? null,
        sexo: u.sexo || null,
        nivel_atividade: u.nivel_atividade || null,
        imc,
        cintura_cm: prefs.cintura_cm,
        relacao_cintura_altura: P.relacaoCinturaAltura(prefs.cintura_cm, u.altura),
      },
      energia: P.calcularEnergia(dados),
      metas,
      agua: P.metaDeAgua(u.peso),
      peso: {
        ...(P.progressoDePeso({ inicial: serie.length ? serie[0].peso : pesoAtual, atual: pesoAtual, alvo: u.peso_alvo }) || {}),
        serie,
      },
      objetivo: { chave: u.objetivo || null, foco: u.foco_principal || null },
      atividade: { ...atividade, dias_com_agua_30: Number(aguaDias.dias) || 0 },
      conquistas: P.calcularConquistas({
        atividade,
        perfilCompleto,
        temFicha: Number(u.total_fichas) > 0,
        temMetaDePeso: u.peso_alvo !== null && u.peso_alvo !== undefined,
        temPreferencias,
        diasDeAgua: Number(aguaDias.dias) || 0,
      }),
      completude: P.calcularCompletude({ ...dados, peso_alvo: u.peso_alvo, temPreferencias }),
      preferencias: prefs,
      restricoes_disponiveis: Object.entries(P.RESTRICOES).map(([chave, texto]) => ({ chave, texto })),
    });
  } catch (err) {
    logger.error(`perfil completo: ${err.message}`);
    return res.status(500).json({ mensagem: 'Erro interno ao montar o perfil.' });
  }
};

const salvarPreferencias = async (req, res) => {
  try {
    const v = P.validarPreferencias(req.body || {});
    if (!v.ok) return res.status(400).json({ mensagem: v.mensagem });
    const campos = Object.keys(v.valores);
    if (!campos.length) return res.status(400).json({ mensagem: 'Nada para salvar.' });

    const pool = await poolPromise;
    const tipos = {
      restricoes: sql.VarChar(200),
      alergias: sql.NVarChar(300),
      nao_gosto: sql.NVarChar(300),
      refeicoes_dia: sql.TinyInt,
      cintura_cm: sql.Decimal(5, 1),
    };
    const pedido = pool.request().input('id', sql.Int, req.usuario.id);
    campos.forEach((c) => pedido.input(c, tipos[c], v.valores[c]));

    // upsert: atualiza só o que veio; cria a linha se for a primeira vez
    const sets = campos.map((c) => `${c} = @${c}`).join(', ');
    await pedido.query(`
      IF EXISTS (SELECT 1 FROM perfilNutricional WHERE usuario_id = @id)
        UPDATE perfilNutricional SET ${sets}, atualizado_em = SYSUTCDATETIME() WHERE usuario_id = @id
      ELSE
        INSERT INTO perfilNutricional (usuario_id, ${campos.join(', ')}) VALUES (@id, ${campos.map((c) => `@${c}`).join(', ')})
    `);
    return res.status(200).json({ mensagem: 'Preferências salvas!', preferencias: await carregarPreferencias(req.usuario.id) });
  } catch (err) {
    if (ehTabelaAusente(err)) {
      logger.warn(`preferencias: tabela ausente (${err.message})`);
      return res.status(503).json({ mensagem: MSG_MIGRACAO, migracao_pendente: true });
    }
    logger.error(`preferencias: ${err.message}`);
    return res.status(500).json({ mensagem: 'Erro ao salvar as preferências.' });
  }
};

module.exports = { obterCompleto, salvarPreferencias, carregarPreferencias };
