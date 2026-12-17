const { sql, poolPromise } = require('../config/db');
const base = require('../services/alimentosBase');

const LIMITE_BUSCA = 100;
const COLUNAS_RESUMO = 'nome_alimento, energia_kcal, proteina, carboidratos, lipideos, fibra_alimentar, calcio, ferro, sodio';

/** Busca por palavras (sem acento, qualquer ordem); sem termo, devolve a tabela da região. */
const listarAlimentos = async (req, res) => {
  try {
    const termo = String(req.query.busca || '').trim().slice(0, 80);
    const regiao = base.regiaoValida(req.query.regiao);

    if (termo) {
      const { linhas } = await base.buscarPorNome(termo, { colunas: '*', top: LIMITE_BUSCA, regiao });
      return res.status(200).json(linhas.map(base.comNomeLegivel));
    }

    const tabela = await base.tabela();
    const filtro = base.filtroRegiao(tabela, regiao);
    const pool = await poolPromise;
    const result = await base
      .aplicarParametros(pool.request(), filtro.params)
      .query(`SELECT * FROM ${tabela} WHERE ${base.SQL_COM_DADOS}${filtro.sql}`);
    return res.status(200).json(result.recordset.map(base.comNomeLegivel));
  } catch (error) {
    console.error('Erro ao listar alimentos:', error);
    return res.status(500).json({ mensagem: 'Erro ao buscar alimentos no banco de dados.' });
  }
};

const buscarAlimentosPorNome = async (req, res) => {
  try {
    const nome = String(req.query.nome || req.query.busca || '').trim().slice(0, 80);

    if (!nome) {
      return res.status(400).json({ mensagem: 'Informe o nome do alimento.' });
    }

    const { linhas } = await base.buscarPorNome(nome, {
      colunas: COLUNAS_RESUMO,
      top: LIMITE_BUSCA,
      regiao: req.query.regiao,
    });
    return res.status(200).json(linhas.map(base.comNomeLegivel));
  } catch (error) {
    console.error('Erro ao buscar alimentos:', error);
    return res.status(500).json({ mensagem: 'Erro interno ao buscar alimento' });
  }
};

const VALIDADE_REGIOES_MS = 5 * 60 * 1000;
let cacheRegioes = { ate: 0, lista: null };

/** Regiões que têm alimentos neste servidor (a Brasil sempre; EUA/Europa depois de "npm run importar:alimentos"). */
const listarRegioes = async (_req, res) => {
  try {
    if (!cacheRegioes.lista || Date.now() > cacheRegioes.ate) {
      const tabela = await base.tabela();
      const pool = await poolPromise;
      const contagens = {};
      if (tabela === 'vwAlimentos') {
        const r = await pool.request().query('SELECT regiao, COUNT(*) AS n FROM vwAlimentos GROUP BY regiao');
        for (const l of r.recordset) contagens[String(l.regiao).trim()] = l.n;
      } else {
        const r = await pool.request().query('SELECT COUNT(*) AS n FROM tbltacoNL');
        contagens.BR = r.recordset[0] ? r.recordset[0].n : 0;
      }
      const lista = Object.entries(base.REGIOES)
        .filter(([codigo]) => contagens[codigo] > 0 || codigo === base.REGIAO_PADRAO)
        .map(([codigo, r]) => ({ codigo, nome: r.nome, fonte: r.fonte, idioma: r.idioma, alimentos: contagens[codigo] || 0 }));
      cacheRegioes = { ate: Date.now() + VALIDADE_REGIOES_MS, lista };
    }
    return res.status(200).json({ padrao: base.REGIAO_PADRAO, regioes: cacheRegioes.lista });
  } catch (error) {
    console.error('Erro ao listar regiões:', error);
    const r = base.REGIOES[base.REGIAO_PADRAO];
    return res.status(200).json({ padrao: base.REGIAO_PADRAO, regioes: [{ codigo: base.REGIAO_PADRAO, nome: r.nome, fonte: r.fonte, idioma: r.idioma, alimentos: 0 }] });
  }
};

/** Medidas caseiras do alimento ("1 colher de sopa" = 25 g). Sem a tabela (migration 009 pendente) → lista vazia. */
const medidasDoAlimento = async (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[A-Za-z0-9_-]{1,50}$/.test(id)) return res.status(400).json({ mensagem: 'Alimento inválido.' });
  try {
    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.NVarChar, id)
      .query('SELECT TOP 12 descricao, gramas FROM dbo.medidasCaseiras WHERE id_alimento = @id ORDER BY id');
    return res.status(200).json(r.recordset.map((m) => ({ descricao: m.descricao, gramas: Number(m.gramas) })));
  } catch (error) {
    if (error && (error.number === 208 || error.number === 207)) return res.status(200).json([]);
    console.error('Erro ao buscar medidas caseiras:', error);
    return res.status(500).json({ mensagem: 'Erro ao buscar medidas.' });
  }
};

/** Só para testes: limpa a lista de regiões guardada. */
const _resetarRegioes = () => { cacheRegioes = { ate: 0, lista: null }; };

module.exports = {
  listarAlimentos,
  buscarAlimentosPorNome,
  listarRegioes,
  medidasDoAlimento,
  _resetarRegioes,
};
