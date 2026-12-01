/**
 * Base de alimentos: busca e escolha da tabela.
 *
 * - Busca por palavras, em qualquer ordem, sem acento e sem diferença entre hífen e espaço
 *   ("carne bovina" acha "Carne-bovina-musculo-cozido"; "feijoes" acha "Feijao-carioca-cozido").
 * - Relevância: a 1ª palavra como palavra inteira no início do nome vem primeiro, depois começo de palavra, depois
 *   qualquer posição; empate → nome mais curto. Sinônimos populares (macaxeira = mandioca) e gênero (bovino/bovina).
 * - Regiões: a TACO (tbltacoNL) é o Brasil. Outras bases (USDA, CIQUAL…) ficam em dbo.alimentosExtra e a view
 *   dbo.vwAlimentos junta tudo (migration 009). Sem a view, tudo continua funcionando só com a TACO.
 */
const { sql, poolPromise } = require('../config/db');

const REGIOES = Object.freeze({
  BR: { nome: 'Brasil', fonte: 'TACO + IBGE', idioma: 'pt-BR' },
  US: { nome: 'Estados Unidos', fonte: 'USDA', idioma: 'en' },
  EU: { nome: 'Europa', fonte: 'CIQUAL', idioma: 'en' },
});
const REGIAO_PADRAO = 'BR';

const COLLATE = 'Latin1_General_100_CI_AI';
const BONUS_COMECA_COM_O_TERMO = 25;
const MAX_PALAVRAS = 5;
/** Nomes populares/regionais → como a base chama ("macaxeira" é "mandioca"). Chaves e valores já normalizados. */
const SINONIMOS = Object.freeze({
  mussarela: 'mozarela', mucarela: 'mozarela', muzzarela: 'mozarela', mozzarela: 'mozarela', mozzarella: 'mozarela',
  espaguete: 'macarrao', espagueti: 'macarrao', spaghetti: 'macarrao', talharim: 'macarrao', penne: 'macarrao', parafuso: 'macarrao',
  macaxeira: 'mandioca', aipim: 'mandioca', castelinha: 'mandioca',
  jerimum: 'abobora',
  bolacha: 'biscoito',
  papaia: 'mamao',
  bergamota: 'tangerina', mexerica: 'tangerina', ponca: 'tangerina',
  refri: 'refrigerante',
});

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'as', 'os', 'em', 'um', 'uma']);

function regiaoValida(regiao) {
  const r = String(regiao || '').trim().toUpperCase();
  return Object.hasOwn(REGIOES, r) ? r : REGIAO_PADRAO;
}

/** minúsculas, sem acento, só letras/dígitos separados por um espaço. */
function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Plural simples do português → singular (os nomes da base estão no singular). */
function singular(palavra) {
  if (palavra.length >= 4 && palavra.endsWith('oes')) return palavra.slice(0, -3) + 'ao';
  if (palavra.length >= 4 && palavra.endsWith('aes')) return palavra.slice(0, -3) + 'ao';
  if (palavra.length > 3 && palavra.endsWith('s') && !palavra.endsWith('ss')) return palavra.slice(0, -1);
  return palavra;
}

/** Raiz para casar gênero ("bovino"/"bovina", "cozido"/"cozida"): tira o "o"/"a" final de palavras com 5+ letras. */
function raiz(palavra) {
  return palavra.length >= 5 && /[oa]$/.test(palavra) ? palavra.slice(0, -1) : palavra;
}

/**
 * Palavras da busca, já na forma que casa com a base.
 * Em português: plural → singular, gênero (bovino/bovina) e sinônimos populares.
 * Em inglês (bases dos EUA e da Europa): só o plural simples ("bananas" → "banana"); "pasta" não vira "past".
 */
function palavrasDaBusca(termo, max = MAX_PALAVRAS, { ingles = false } = {}) {
  const vistas = new Set();
  const palavras = [];
  for (const p of normalizar(termo).split(' ')) {
    if (!p || PALAVRAS_VAZIAS.has(p) || (p.length < 2 && !/\d/.test(p))) continue;
    const s = ingles
      ? (p.length > 3 && p.endsWith('s') && !p.endsWith('ss') ? p.slice(0, -1) : p)
      : raiz(singular(SINONIMOS[singular(p)] || SINONIMOS[p] || p));
    if (vistas.has(s)) continue;
    vistas.add(s);
    palavras.push(s);
    if (palavras.length >= max) break;
  }
  return palavras;
}

/**
 * WHERE + ORDER BY + parâmetros da busca por nome.
 * @returns {{ where: string, order: string, params: Array<[string, string]> } | null} null = nada a buscar.
 */
function montarBusca(termo, { ingles = false } = {}) {
  const palavras = palavrasDaBusca(termo, MAX_PALAVRAS, { ingles });
  if (!palavras.length) return null;
  const col = `nome_alimento COLLATE ${COLLATE}`;
  const params = [];
  const condicoes = palavras.map((p, i) => {
    params.push([`b${i}`, `%${p}%`]);
    return `${col} LIKE @b${i}`;
  });
  params.push(
    ['be', palavras[0]],
    ['bx', `${palavras[0]}-%`],
    ['by', `${palavras[0]} %`],
    ['bc', `${palavras[0]},%`],
    ['bp', `${palavras[0]}s,%`],
    ['bq', `${palavras[0]}s %`],
    ['br', `${palavras[0]}es,%`],
    ['bu', `${palavras[0]}es %`],
    ['bi', `${palavras[0]}%`],
    ['bh', `%-${palavras[0]}%`],
    ['bs', `% ${palavras[0]}%`]
  );
  const palavraEmQualquerLugar = ingles ? ` OR ${col} LIKE @bh OR ${col} LIKE @bs` : '';
  return {
    where: condicoes.join(' AND '),
    order: `CASE WHEN ${col} LIKE @be OR ${col} LIKE @bx OR ${col} LIKE @by OR ${col} LIKE @bc OR ${col} LIKE @bp OR ${col} LIKE @bq OR ${col} LIKE @br OR ${col} LIKE @bu${palavraEmQualquerLugar} THEN 0 WHEN ${col} LIKE @bi THEN 1 WHEN ${col} LIKE @bh OR ${col} LIKE @bs THEN 2 ELSE 3 END, LEN(nome_alimento), nome_alimento`,
    params,
  };
}

function aplicarParametros(request, params) {
  for (const [nome, valor] of params) request.input(nome, sql.VarChar, valor);
  return request;
}

/** "Carne-bovina-musculo-cozido" → "Carne bovina musculo cozido" (a TACO usa hífen no lugar de espaço). */
function nomeLegivel(nome) {
  return String(nome || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Nome como deve ser gravado no diário e nas fichas: só os alimentos da TACO (id numérico) usam hífen no lugar de
 * espaço; "Couve-flor" do IBGE e "oven-roasted" do USDA ficam como são.
 */
function nomeParaSalvar(id, nome) {
  return /^\d+$/.test(String(id)) ? nomeLegivel(nome) : String(nome || '');
}

/* ---------- Escolha da tabela (view com todas as regiões, se já existir) ---------- */
const VALIDADE_COM_VIEW_MS = 5 * 60 * 1000;
const VALIDADE_SEM_VIEW_MS = 30 * 1000;
let cache = { ate: 0, nome: 'tbltacoNL', popularidade: false };

/** 'vwAlimentos' quando a migration 009 foi aplicada; senão 'tbltacoNL' (só Brasil). */
async function tabela() {
  if (Date.now() < cache.ate) return cache.nome;
  let nome = 'tbltacoNL';
  let popularidade = false;
  try {
    const pool = await poolPromise;
    const r = await pool
      .request()
      .query("SELECT OBJECT_ID('dbo.vwAlimentos') AS vw_alimentos_id, COL_LENGTH('dbo.vwAlimentos', 'popularidade') AS vw_popularidade");
    const l = r && r.recordset && r.recordset[0];
    if (l && l.vw_alimentos_id) {
      nome = 'vwAlimentos';
      popularidade = Boolean(l.vw_popularidade);
    }
  } catch (_) {
    /* sem banco ou sem permissão: segue só com a TACO */
  }
  cache = { ate: Date.now() + (nome === 'vwAlimentos' ? VALIDADE_COM_VIEW_MS : VALIDADE_SEM_VIEW_MS), nome, popularidade };
  return nome;
}

/** Filtro de região; só existe quando a base é a view. */
function filtroRegiao(nomeTabela, regiao) {
  if (nomeTabela !== 'vwAlimentos') return { sql: '', params: [] };
  return { sql: ' AND regiao = @regiao', params: [['regiao', regiaoValida(regiao)]] };
}

/**
 * Busca por nome já com tabela e região resolvidas.
 * @returns {Promise<{ linhas: object[], vazia: boolean }>}
 */
async function buscarPorNome(termo, { colunas, top = 15, regiao } = {}) {
  const regiaoFinal = regiaoValida(regiao);
  const busca = montarBusca(termo, { ingles: REGIOES[regiaoFinal].idioma !== 'pt-BR' });
  if (!busca) return { linhas: [], vazia: true };
  const nomeTabela = await tabela();
  const reg = filtroRegiao(nomeTabela, regiao);
  const pool = await poolPromise;
  // 'fonte' (TACO, IBGE, USDA…) sempre acompanha o resultado; sem a view, tudo é TACO.
  // no empate de relevância, a base oficial brasileira (TACO) vem antes das extras
  // (e, nas bases estrangeiras, o alimento mais procurado antes: coluna popularidade, migration 011)
  // Em inglês a palavra vale em qualquer posição, então quem COMEÇA com ela ganha um bônus: "Milk, whole" passa de
  // "Yogurt, plain, skim milk", e "Fish, salmon, Atlantic" (muito popular) continua antes de "Salmon nuggets".
  const bonusInicio = REGIOES[regiaoFinal].idioma !== 'pt-BR'
    ? ` + CASE WHEN ${['be', 'bx', 'by', 'bc', 'bp', 'bq', 'br', 'bu'].map((p) => `nome_alimento COLLATE ${COLLATE} LIKE @${p}`).join(' OR ')} THEN ${BONUS_COMECA_COM_O_TERMO} ELSE 0 END`
    : '';
  const preferencias = cache.popularidade
    ? `CASE WHEN fonte = 'TACO' THEN 0 ELSE 1 END, (ISNULL(popularidade, 50)${bonusInicio}) DESC, `
    : "CASE WHEN fonte = 'TACO' THEN 0 ELSE 1 END, ";
  const ordem = nomeTabela === 'vwAlimentos' ? busca.order.replace('END, LEN(', `END, ${preferencias}LEN(`) : busca.order;
  const fonte = nomeTabela === 'vwAlimentos' ? 'fonte' : "'TACO' AS fonte";
  const selecao = colunas === '*' ? (nomeTabela === 'vwAlimentos' ? '*' : `*, ${fonte}`) : `${colunas}, ${fonte}`;
  const r = await aplicarParametros(pool.request(), [...busca.params, ...reg.params]).query(`
    SELECT TOP ${Math.max(1, Math.min(200, top | 0))} ${selecao}
    FROM ${nomeTabela}
    WHERE ${busca.where}${reg.sql}
    ORDER BY ${ordem}
  `);
  return { linhas: r.recordset || [], vazia: false };
}

module.exports = {
  REGIOES,
  REGIAO_PADRAO,
  regiaoValida,
  normalizar,
  palavrasDaBusca,
  montarBusca,
  aplicarParametros,
  nomeLegivel,
  nomeParaSalvar,
  tabela,
  filtroRegiao,
  buscarPorNome,
  _test: { resetar: () => { cache = { ate: 0, nome: 'tbltacoNL', popularidade: false }; } },
};
