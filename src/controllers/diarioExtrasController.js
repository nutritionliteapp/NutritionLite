/**
 * Atalhos do diário: alimentos recentes, copiar a refeição de outro dia, editar a quantidade,
 * água e refeições salvas. Tudo sempre filtrado pelo usuário do token.
 */
const { sql, poolPromise } = require('../config/db');
const logger = require('../utils/logger');
const repo = require('../services/diarioRepo');
const { validateQuantity, roundNutrient } = require('../services/nutritionCalculator');

const MAX_RECENTES = 12;
const MAX_SALVAS = 30;
const MAX_ITENS_SALVOS = 30;
const MAX_COPOS = 30;
const CAMPOS = ['kcal', 'proteina', 'carboidratos', 'gordura', 'fibra', 'sodio_mg'];
const MSG_MIGRACAO = 'Este recurso ainda não foi habilitado neste servidor (falta rodar "npm run migrar").';

function responderErro(res, err, contexto) {
  if (repo.ehTabelaAusente(err)) {
    logger.warn(`${contexto}: tabela ausente (${err.message})`);
    return res.status(503).json({ mensagem: MSG_MIGRACAO, migracao_pendente: true });
  }
  logger.error(`${contexto}: ${err.message}`);
  return res.status(500).json({ mensagem: 'Erro interno. Tente novamente.' });
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const idValido = (v) => {
  const id = parseInt(v, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Valores por 100 g de um item já registrado (para repetir um alimento que não está na TACO). */
function por100g(item) {
  const q = num(item.quantidade_g);
  const r = (v) => (q > 0 ? roundNutrient((num(v) * 100) / q) : 0);
  return { kcal: r(item.kcal), proteina: r(item.proteina), carboidratos: r(item.carboidratos), gordura: r(item.gordura), fibra: r(item.fibra) };
}

/** O que a tela precisa para recolocar um item na lista "para salvar". */
function paraRepetir(item) {
  const q = num(item.quantidade_g);
  return {
    nome: item.nome_alimento,
    alimento_id: item.alimento_id || null,
    quantidade_g: q,
    kcal: num(item.kcal),
    estimativa_100g: item.alimento_id ? null : por100g(item),
  };
}

const recentes = async (req, res) => {
  try {
    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .query(`
        SELECT TOP 200 nome_alimento, alimento_id, quantidade_g, kcal, proteina, carboidratos, gordura, fibra
        FROM diarioRefeicoes
        WHERE usuario_id = @id
        ORDER BY id DESC
      `);
    const vistos = new Set();
    const itens = [];
    for (const linha of r.recordset) {
      const chave = linha.alimento_id || String(linha.nome_alimento).toLowerCase();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      itens.push(paraRepetir(linha));
      if (itens.length === MAX_RECENTES) break;
    }
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(itens);
  } catch (err) {
    return responderErro(res, err, 'diario recentes');
  }
};

const copiar = async (req, res) => {
  try {
    const { de, para, refeicao } = req.body || {};
    if (!repo.dataValida(de) || !repo.dataValida(para) || de === para) {
      return res.status(400).json({ mensagem: 'Datas inválidas. Use AAAA-MM-DD.' });
    }
    if (para > repo.hojeBrasilia()) return res.status(400).json({ mensagem: 'Não é possível registrar refeições futuras.' });
    if (!repo.REFEICOES_VALIDAS.includes(refeicao)) return res.status(400).json({ mensagem: 'Refeição inválida.' });

    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .input('de', sql.VarChar, de)
      .input('para', sql.VarChar, para)
      .input('refeicao', sql.VarChar, refeicao)
      .query(`
        INSERT INTO diarioRefeicoes
          (usuario_id, data, refeicao, nome_alimento, alimento_id, quantidade_g, kcal, proteina, carboidratos, gordura, fibra, sodio_mg, origem, estimado)
        SELECT usuario_id, CAST(@para AS DATE), refeicao, nome_alimento, alimento_id, quantidade_g, kcal, proteina, carboidratos, gordura, fibra, sodio_mg, origem, estimado
        FROM diarioRefeicoes
        WHERE usuario_id = @id AND data = CAST(@de AS DATE) AND refeicao = @refeicao
      `);
    if (!r.rowsAffected || !r.rowsAffected[0]) return res.status(404).json({ mensagem: 'Não há nada para copiar dessa refeição.' });
    const resumo = await repo.resumoDoDia(req.usuario.id, para);
    return res.status(201).json({ mensagem: 'Refeição copiada!', ...resumo });
  } catch (err) {
    return responderErro(res, err, 'diario copiar');
  }
};

const editar = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ mensagem: 'ID inválido.' });
    const q = validateQuantity(req.body && req.body.quantidade_g);
    if (!q.ok) return res.status(400).json({ mensagem: q.mensagem.replace('quantity_g', 'quantidade_g') });

    const pool = await poolPromise;
    // os valores já registrados são proporcionais à quantidade: basta aplicar a razão nova/antiga, no próprio UPDATE
    const r = await pool
      .request()
      .input('id', sql.Int, id)
      .input('usuario_id', sql.Int, req.usuario.id)
      .input('q', sql.Float, q.value)
      .query(`
        UPDATE diarioRefeicoes
        SET ${CAMPOS.map((c) => `${c} = ROUND(${c} * @q / quantidade_g, 2)`).join(', ')}, quantidade_g = @q
        WHERE id = @id AND usuario_id = @usuario_id AND quantidade_g > 0
      `);
    if (!r.rowsAffected || !r.rowsAffected[0]) return res.status(404).json({ mensagem: 'Registro não encontrado.' });
    return res.status(200).json({ mensagem: 'Quantidade atualizada.' });
  } catch (err) {
    return responderErro(res, err, 'diario editar');
  }
};

const obterAgua = async (req, res) => {
  try {
    const data = req.query.data || repo.hojeBrasilia();
    if (!repo.dataValida(data)) return res.status(400).json({ mensagem: 'Data inválida. Use AAAA-MM-DD.' });
    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .input('data', sql.VarChar, data)
      .query('SELECT copos FROM diarioAgua WHERE usuario_id = @id AND data = CAST(@data AS DATE)');
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ data, copos: r.recordset[0] ? r.recordset[0].copos : 0 });
  } catch (err) {
    return responderErro(res, err, 'diario obterAgua');
  }
};

const salvarAgua = async (req, res) => {
  try {
    const { data, copos } = req.body || {};
    if (!repo.dataValida(data) || data > repo.hojeBrasilia()) return res.status(400).json({ mensagem: 'Data inválida.' });
    if (!Number.isInteger(copos) || copos < 0 || copos > MAX_COPOS) {
      return res.status(400).json({ mensagem: `Informe de 0 a ${MAX_COPOS} copos.` });
    }
    const pool = await poolPromise;
    await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .input('data', sql.VarChar, data)
      .input('copos', sql.Int, copos)
      .query(`
        IF EXISTS (SELECT 1 FROM diarioAgua WHERE usuario_id = @id AND data = CAST(@data AS DATE))
          UPDATE diarioAgua SET copos = @copos WHERE usuario_id = @id AND data = CAST(@data AS DATE)
        ELSE
          INSERT INTO diarioAgua (usuario_id, data, copos) VALUES (@id, CAST(@data AS DATE), @copos)
      `);
    return res.status(200).json({ data, copos });
  } catch (err) {
    return responderErro(res, err, 'diario salvarAgua');
  }
};

function lerItens(texto) {
  try {
    const v = JSON.parse(texto);
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

const listarSalvas = async (req, res) => {
  try {
    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .query(`SELECT TOP ${MAX_SALVAS} id, nome, itens FROM refeicoesSalvas WHERE usuario_id = @id ORDER BY id DESC`);
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(r.recordset.map((l) => ({ id: l.id, nome: l.nome, itens: lerItens(l.itens) })));
  } catch (err) {
    return responderErro(res, err, 'diario listarSalvas');
  }
};

/** Guarda uma refeição já registrada: o conteúdo vem do banco, não do navegador. */
const criarSalva = async (req, res) => {
  try {
    const { data, refeicao } = req.body || {};
    const nome = String((req.body && req.body.nome) || '').trim().slice(0, 60);
    if (!nome) return res.status(400).json({ mensagem: 'Dê um nome para a refeição.' });
    if (!repo.dataValida(data) || !repo.REFEICOES_VALIDAS.includes(refeicao)) {
      return res.status(400).json({ mensagem: 'Refeição inválida.' });
    }
    const pool = await poolPromise;
    const total = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .query('SELECT COUNT(*) AS n FROM refeicoesSalvas WHERE usuario_id = @id');
    if (total.recordset[0] && total.recordset[0].n >= MAX_SALVAS) {
      return res.status(400).json({ mensagem: `Você já tem ${MAX_SALVAS} refeições salvas. Apague uma para salvar outra.` });
    }
    const origem = await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .input('data', sql.VarChar, data)
      .input('refeicao', sql.VarChar, refeicao)
      .query(`
        SELECT TOP ${MAX_ITENS_SALVOS} nome_alimento, alimento_id, quantidade_g, kcal, proteina, carboidratos, gordura, fibra
        FROM diarioRefeicoes
        WHERE usuario_id = @id AND data = CAST(@data AS DATE) AND refeicao = @refeicao
        ORDER BY id
      `);
    if (!origem.recordset.length) return res.status(404).json({ mensagem: 'Essa refeição está vazia.' });
    await pool
      .request()
      .input('id', sql.Int, req.usuario.id)
      .input('nome', sql.NVarChar, nome)
      .input('itens', sql.NVarChar, JSON.stringify(origem.recordset.map(paraRepetir)))
      .query('INSERT INTO refeicoesSalvas (usuario_id, nome, itens) VALUES (@id, @nome, @itens)');
    return res.status(201).json({ mensagem: 'Refeição salva!' });
  } catch (err) {
    return responderErro(res, err, 'diario criarSalva');
  }
};

const apagarSalva = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ mensagem: 'ID inválido.' });
    const pool = await poolPromise;
    const r = await pool
      .request()
      .input('id', sql.Int, id)
      .input('usuario_id', sql.Int, req.usuario.id)
      .query('DELETE FROM refeicoesSalvas WHERE id = @id AND usuario_id = @usuario_id');
    if (!r.rowsAffected || !r.rowsAffected[0]) return res.status(404).json({ mensagem: 'Registro não encontrado.' });
    return res.status(200).json({ mensagem: 'Removida.' });
  } catch (err) {
    return responderErro(res, err, 'diario apagarSalva');
  }
};

module.exports = { recentes, copiar, editar, obterAgua, salvarAgua, listarSalvas, criarSalva, apagarSalva, por100g, MAX_COPOS };
