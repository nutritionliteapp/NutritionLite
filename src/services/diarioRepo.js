/**
 * Acesso ao banco do diário alimentar e do perfil de metas (SQL parametrizado).
 * Quem chama trata os erros 207/208 (coluna/tabela ausente) com `ehTabelaAusente`.
 */
const { sql, poolPromise } = require('../config/db');
const { SQL_COM_DADOS, doDiaADia, ordemDoDiaADia, singular } = require('./alimentosBase');
const { roundNutrient, scaleNutrient } = require('./nutritionCalculator');
const { calcularMetas, somarDia, progressoDoDia } = require('./metasDiarias');

const REFEICOES_VALIDAS = Object.freeze(['cafe_da_manha', 'almoco', 'lanche', 'jantar', 'ceia']);
const OFFSET_BRASILIA_MS = 3 * 60 * 60 * 1000;

function hojeBrasilia(agora = Date.now()) {
  return new Date(agora - OFFSET_BRASILIA_MS).toISOString().slice(0, 10);
}

function horaBrasilia(agora = Date.now()) {
  return new Date(agora - OFFSET_BRASILIA_MS).getUTCHours();
}

/** AAAA-MM-DD válido (e real: recusa 2026-02-31). */
function dataValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

/** 207 = coluna, 208 = tabela inexistente: a migration 005 ainda não foi aplicada. */
function ehTabelaAusente(err) {
  return Boolean(err && (err.number === 207 || err.number === 208));
}

/** TACO traz "Tr"/"NA" em alguns campos: só vale o que tem dígito. */
function valorTaco(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).trim();
  if (!/\d/.test(s)) return 0;
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/** Macros de um alimento da TACO (valores por 100 g) para `quantidadeG` gramas. */
function macrosDaTaco(linha, quantidadeG) {
  return {
    kcal: scaleNutrient(valorTaco(linha.energia_kcal), quantidadeG),
    proteina: scaleNutrient(valorTaco(linha.proteina), quantidadeG),
    carboidratos: scaleNutrient(valorTaco(linha.carboidratos), quantidadeG),
    gordura: scaleNutrient(valorTaco(linha.lipideos), quantidadeG),
    fibra: scaleNutrient(valorTaco(linha.fibra_alimentar), quantidadeG),
    sodio_mg: scaleNutrient(valorTaco(linha.sodio), quantidadeG),
  };
}

/**
 * Objetivo e medidas do usuário → metas diárias estimadas.
 * Tenta a consulta mais completa (com sexo e atividade da migration 007) e recua, variante a variante,
 * quando colunas ainda não existem neste banco (erro 207).
 */
async function metasDoUsuario(usuarioId) {
  const pool = await poolPromise;
  const variantes = [
    'COALESCE(m.objetivo_atual, f.objetivo) AS objetivo, u.sexo, u.nivel_atividade',
    'COALESCE(m.objetivo_atual, f.objetivo) AS objetivo',
    'f.objetivo AS objetivo',
  ];

  let resultado;
  for (let i = 0; i < variantes.length; i++) {
    try {
      resultado = await pool.request().input('id', sql.Int, usuarioId).query(`
        SELECT u.nome, u.peso, u.altura, u.idade, ${variantes[i]}
        FROM usuarios u
        LEFT JOIN metasUsuario m ON m.usuario_id = u.id
        OUTER APPLY (SELECT TOP 1 objetivo FROM fichaAlimentar WHERE usuario_id = u.id ORDER BY data_criacao DESC, id DESC) f
        WHERE u.id = @id
      `);
      break;
    } catch (err) {
      if (!ehTabelaAusente(err) || i === variantes.length - 1) throw err;
    }
  }

  const perfil = resultado.recordset[0] || null;
  return { perfil, metas: perfil ? calcularMetas(perfil) : null };
}

async function itensDoDia(usuarioId, data) {
  const pool = await poolPromise;
  const r = await pool
    .request()
    .input('id', sql.Int, usuarioId)
    .input('data', sql.VarChar, data)
    .query(`
      SELECT id, refeicao, nome_alimento, alimento_id, quantidade_g, kcal, proteina, carboidratos,
             gordura, fibra, sodio_mg, origem, estimado
      FROM diarioRefeicoes
      WHERE usuario_id = @id AND data = CAST(@data AS DATE)
      ORDER BY id
    `);
  return r.recordset;
}

async function resumoDoDia(usuarioId, data) {
  const [itens, { metas }] = await Promise.all([itensDoDia(usuarioId, data), metasDoUsuario(usuarioId)]);
  const total = somarDia(itens);
  return { data, itens, total, metas, progresso: progressoDoDia(total, metas) };
}

/** Uma consulta por item: melhor correspondência na TACO pelo nome (ou null). */
async function acharNaTaco(nome) {
  const pool = await poolPromise;
  const palavras = normalizarTexto(nome)
    .split(' ')
    .filter((p) => p.length > 2)
    .map(singular); // a foto pode dizer "bananas" ou "ovos"; a base está no singular
  if (!palavras.length) return null;
  // a TACO não tem leite de vaca líquido com valores: melhor ficar a estimativa da IA que virar leite de coco
  if (/^leites?$/.test(normalizarTexto(nome).trim())) return null;
  const preferidos = doDiaADia(nome);

  const r = await pool
    .request()
    .input('p', sql.VarChar, `%${palavras[0]}%`)
    .query(`
      SELECT TOP 200 id_alimento, nome_alimento, energia_kcal, proteina, carboidratos, lipideos,
             fibra_alimentar, sodio
      FROM tbltacoNL WHERE nome_alimento LIKE @p AND ${SQL_COM_DADOS}
      ORDER BY ${ordemDoDiaADia(preferidos)}LEN(nome_alimento)
    `);

  const pediuPo = normalizarTexto(nome).split(' ').includes('po');
  // "leite" na foto é o líquido: não casar com a versão em pó (e quem diz "em pó" só casa com o pó)
  const candidatos = r.recordset
    .map((linha) => ({ linha, alvo: normalizarTexto(linha.nome_alimento) }))
    .filter(({ alvo }) => alvo.split(' ').includes('po') === pediuPo);
  // Se há alimento que COMEÇA com a palavra principal, só esses valem ("leite integral" não é "canjica com leite").
  // palavra inteira primeiro ("maçã" não é "macaúba"); sem isso, o começo da palavra (plural: "bananas")
  const palavraInteira = candidatos.filter(({ alvo }) => alvo.split(' ')[0] === palavras[0]);
  const comecam = palavraInteira.length ? palavraInteira : candidatos.filter(({ alvo }) => alvo.startsWith(palavras[0]));
  const minimo = Math.min(2, palavras.length); // nome com várias palavras precisa de ao menos duas em comum

  let melhor = null;
  let melhorPontos = 0;
  for (const { linha, alvo } of comecam.length ? comecam : candidatos) {
    const pontos = palavras.reduce((soma, p) => soma + (alvo.includes(p) ? 1 : 0), 0);
    // desempate: nomes mais curtos (o alimento "puro") ganham; ex.: "Arroz, cozido" > "Arroz, tipo 1, cozido".
    // Prato fotografado está pronto para comer: sem pedir "cru" ou miúdos, essas versões perdem o desempate
    // (feijão cru tem 4x as calorias do cozido).
    const partes = alvo.split(' ');
    const naoPedida = (lista) => lista.some((x) => partes.includes(x) && !palavras.includes(x));
    const precisaCozinhar = ['arroz', 'feijao', 'frango', 'carne', 'porco', 'peixe', 'macarrao', 'mandioca', 'batata', 'lentilha', 'ervilha', 'ovo'].includes(palavras[0]);
    const penalidade =
      (precisaCozinhar && naoPedida(['cru', 'crua']) ? 0.4 : 0) +
      (naoPedida(['coracao', 'figado', 'bucho', 'moela', 'lingua']) ? 0.3 : 0) +
      (naoPedida(['doce', 'barra', 'frita', 'frito', 'instantaneo', 'farofa', 'chips', 'pure', 'extrato', 'suco']) ? 0.2 : 0);
    // "banana" sozinha é a prata ou a nanica, não a que tiver o nome mais curto
    const posicao = preferidos.indexOf(linha.nome_alimento);
    const preferencia = posicao < 0 ? 0 : 0.2 - posicao * 0.05;
    const ajustado = pontos + preferencia - penalidade - alvo.length / 1000;
    if (pontos >= minimo && ajustado > melhorPontos) {
      melhorPontos = ajustado;
      melhor = linha;
    }
  }
  return melhor;
}

function normalizarTexto(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  REFEICOES_VALIDAS,
  hojeBrasilia,
  horaBrasilia,
  dataValida,
  ehTabelaAusente,
  valorTaco,
  macrosDaTaco,
  metasDoUsuario,
  itensDoDia,
  resumoDoDia,
  acharNaTaco,
  normalizarTexto,
  roundNutrient,
};
