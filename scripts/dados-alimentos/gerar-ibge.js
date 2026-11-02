/**
 * IBGE — POF 2008-2009: "Tabela de Composição Nutricional dos Alimentos Consumidos no Brasil" e
 * "Tabela de Medidas Referidas" (arquivos públicos do IBGE; citar a fonte) → data/alimentos/ibge.json
 *
 *   node scripts/dados-alimentos/gerar-ibge.js --entrada <pasta com tabelacompleta.xls e tabelamedidas.xls> [--revisar]
 *
 * Baixar em https://ftp.ibge.gov.br/Orcamentos_Familiares/Pesquisa_de_Orcamentos_Familiares_2008_2009/
 *   (Tabelas_de_Composicao_Nutricional_dos_Alimentos_Consumidos_no_Brasil/tabelacompleta.zip e
 *    Tabela_de_Medidas_Referidas_para_os_Alimentos_Consumidos_no_Brasil/tabelamedidas.zip)
 * Precisa do pacote "xlsx" só para rodar este script:  npm i --no-save xlsx
 * Lê a TACO do banco do .env para NÃO repetir alimentos que a TACO já tem: o que for o mesmo alimento é descartado
 * e suas medidas caseiras passam a valer para o alimento da TACO.
 */
require('dotenv').config();
const path = require('path');
const XLSX = require('xlsx');
const { COLUNAS, numero, gravar, argumento } = require('./comum');
const { palavrasDaBusca } = require('../../src/services/alimentosBase');

const entrada = argumento('entrada');
if (!entrada) { console.error('Informe --entrada <pasta com os .xls do IBGE>'); process.exit(1); }
const revisar = process.argv.includes('--revisar');

const planilha = (arq, aba) => {
  const wb = XLSX.readFile(path.join(entrada, arq));
  return XLSX.utils.sheet_to_json(wb.Sheets[aba === undefined ? wb.SheetNames[0] : aba], { header: 1, defval: '' });
};

// coluna da planilha de composição → coluna do banco
const COL_IBGE = {
  energia_kcal: 6, proteina: 7, lipideos: 8, carboidratos: 9, fibra_alimentar: 10, calcio: 11, magnesio: 12,
  manganes: 13, fosforo: 14, ferro: 15, sodio: 16, potassio: 18, cobre: 19, zinco: 20, retinol: 22, tiamina: 24,
  riboflavina: 25, niacina: 26, piridoxina: 28, vitamina_C: 33, colesterol: 34,
};

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
// "chur-\nrasco" (hífen de quebra de linha da planilha) → "churrasco"; hífen de palavra composta continua.
const limpa = (s) => String(s || '').replace(/-\s*[\r\n]+\s*/g, '').replace(/\s+/g, ' ').replace(/-\s+/g, '-').trim();

function capitalizar(texto) {
  const t = limpa(texto).toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "Frito(a)" → "frito"; "Grelhado(a)/brasa/churrasco" → "grelhado, brasa, churrasco"; "Não se aplica" → "". */
function preparacao(txt) {
  const t = semAcento(limpa(txt)).toLowerCase();
  if (!t || t.includes('nao se aplica')) return '';
  return limpa(String(txt).replace(/\(a\)/gi, '').replace(/\//g, ', ').toLowerCase()).replace(/chur-\s*rasco/g, 'churrasco');
}

/* ---- Medidas referidas (nome com acento + medidas caseiras) ---- */
const medidas = new Map(); // "codAlim|codPrep" -> [[descricao, gramas]]
const nomesComAcento = new Map(); // codAlim -> nome
const prepComAcento = new Map(); // "codAlim|codPrep" -> preparação
const grupoDoAlimento = new Map();
{
  const wb = XLSX.readFile(path.join(entrada, 'tabelamedidas.xls'));
  for (const aba of wb.SheetNames) {
    let grupo = null;
    for (const r of XLSX.utils.sheet_to_json(wb.Sheets[aba], { header: 1, defval: '' })) {
      if (typeof r[0] === 'string' && r[0] && r.slice(1).every((c) => c === '') && !/continua|Tabela de Medidas|^Código/i.test(r[0])) {
        grupo = limpa(r[0]);
        continue;
      }
      const cod = Number(r[0]);
      if (!Number.isFinite(cod) || cod < 1000000 || !r[1]) continue;
      const chave = `${cod}|${Number(r[2])}`;
      nomesComAcento.set(cod, limpa(r[1]));
      prepComAcento.set(chave, limpa(r[3]));
      if (grupo) grupoDoAlimento.set(cod, grupo);
      const nomeMedida = limpa(r[5]);
      const gramas = numero(r[8]);
      if (!nomeMedida || !gramas || gramas <= 0 || /^(grama|quilo)$/i.test(nomeMedida)) continue;
      const lista = medidas.get(chave) || [];
      if (!lista.some(([d, g]) => d === nomeMedida && g === gramas)) lista.push([nomeMedida, gramas]);
      medidas.set(chave, lista);
    }
  }
}

/* ---- Composição ---- */
const linhas = planilha('tabelacompleta.xls').slice(4).filter((r) => r[0] !== '' && !Number.isNaN(Number(r[0])));
const ibge = linhas.map((r) => {
  const cod = Number(r[0]);
  const prepCod = Number(r[2]);
  const chave = `${cod}|${prepCod}`;
  const alimento = nomesComAcento.get(cod) || capitalizar(r[1]);
  const prep = preparacao(prepComAcento.get(chave) || r[3]);
  const nome = (prep ? `${alimento}, ${prep}` : alimento).replace(/\s+,/g, ',').slice(0, 255);
  const v = Object.fromEntries(Object.entries(COL_IBGE).map(([col, i]) => [col, numero(r[i])]));
  if (v.energia_kcal !== null) v.energia_kj = Math.round(v.energia_kcal * 4.184);
  return { id: `IBGE${cod}-${prepCod}`, chave, nome, grupo: grupoDoAlimento.get(cod) || null, v, ref: Number(r[4]), referencia: r[5] };
})
  // Controle de qualidade: sem energia, ou com proteína+gordura+carboidrato acima de 110 g por 100 g (erro da planilha), não entra.
  .filter((i) => i.v.energia_kcal !== null && (i.v.proteina || 0) + (i.v.lipideos || 0) + (i.v.carboidratos || 0) <= 110);

/* ---- TACO (do banco) para não repetir ---- */
async function carregarTaco() {
  const { poolPromise } = require('../../src/config/db');
  const pool = await poolPromise;
  const r = await pool.request().query('SELECT id_alimento, nome_alimento, energia_kcal, proteina, lipideos, carboidratos FROM tbltacoNL');
  return r.recordset.map((t) => ({
    id: String(t.id_alimento),
    nome: t.nome_alimento,
    principais: principais(String(t.nome_alimento)),
    preparos: preparos(String(t.nome_alimento)),
    kcal: numero(t.energia_kcal), p: numero(t.proteina), l: numero(t.lipideos), c: numero(t.carboidratos),
  }));
}

const perto = (a, b, tol) => a !== null && b !== null && Math.abs(a - b) <= tol;

// Palavras de PREPARO ("cozido", "frita"…) e genéricas não identificam o alimento: comparar só o resto.
const PREPARO = new Set(['cru', 'crua', 'cozid', 'frit', 'assad', 'refogad', 'grelhad', 'ensopad', 'empanad', 'brasa', 'churrasco',
  'hidratad', 'desidratad', 'congelad', 'enlatad', 'conserv', 'salgad', 'milanes', 'molho', 'sopa']);
const GENERICAS = new Set(['com', 'sem', 'tipo', 'qualquer', 'sabor', 'natural', 'inteir', 'tradicional', 'comum', 'nao', 'especificad', 'organic']);
const subconjunto = (menor, maior) => menor.size > 0 && [...menor].every((x) => maior.has(x));
// o que vem entre parênteses ("Arroz (polido, parboilizado)") só descreve o alimento: não entra na comparação
const principais = (nome) => new Set(palavrasDaBusca(nome.replace(/\([^)]*\)/g, ' ').replace(/-/g, ' '), 40).filter((p) => !PREPARO.has(p) && !GENERICAS.has(p) && !/^\d+$/.test(p)));
const preparos = (nome) => new Set(palavrasDaBusca(nome.replace(/-/g, ' '), 40).filter((p) => PREPARO.has(p)).map((p) => (p === 'crua' ? 'cru' : p)));

function jaccard(a, b) {
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i || 1);
}
const mesmoPreparo = (a, b) => !a.size || !b.size || [...a].some((x) => b.has(x));

/** Primeiro ingrediente da "descrição na referência": "Arroz, tipo 1, cozido (99,02g) + Oil, soybean (0,98ml)" → "Arroz, tipo 1, cozido". */
const primeiroDaReferencia = (txt) => limpa(String(txt || '').split(/\s*\(\d[\d.,]*\s*(?:g|ml)\)/i)[0]);

/**
 * Mesmo alimento da TACO? (1) a referência do IBGE é um alimento da TACO (receita = TACO + um pouco de óleo, etc.);
 * (2) os 4 macros são copiados da TACO e o alimento principal coincide; (3) nome quase igual, mesmo preparo e calorias
 * até 15% (ou 6 kcal) de diferença.
 */
function acharNaTaco(item, taco) {
  const mp = principais(item.nome);
  const pp = preparos(item.nome);
  const ref = primeiroDaReferencia(item.referencia);
  const refMp = ref ? principais(ref) : null;
  const refPp = ref ? preparos(ref) : null;
  let melhor = null;
  for (const t of taco) {
    const j = jaccard(mp, t.principais);
    let pontos = 0;
    let motivo = '';
    if (refMp && refMp.size && jaccard(refMp, t.principais) >= 0.99 && (subconjunto(mp, t.principais) || j >= 0.6) && mesmoPreparo(refPp, t.preparos) && item.ref !== 1 &&
      (t.kcal === null || Math.abs(item.v.energia_kcal - t.kcal) <= Math.max(10, t.kcal * 0.2))) {
      pontos = 3; motivo = 'referência = TACO';
    } else if (j >= 0.5 && perto(item.v.energia_kcal, t.kcal, 2) && perto(item.v.proteina ?? 0, t.p ?? 0, 0.3) &&
      perto(item.v.lipideos ?? 0, t.l ?? 0, 0.3) && perto(item.v.carboidratos ?? 0, t.c ?? 0, 0.5)) {
      pontos = 2 + j; motivo = 'macros iguais';
    } else if (j >= 0.6 && mesmoPreparo(pp, t.preparos) && t.kcal !== null &&
      Math.abs(item.v.energia_kcal - t.kcal) <= Math.max(6, t.kcal * 0.15)) {
      pontos = j; motivo = 'nome parecido';
    }
    if (pontos > 0 && (!melhor || pontos > melhor.pontos)) melhor = { t, pontos, motivo };
  }
  return melhor;
}

(async () => {
  const taco = await carregarTaco();
  const novos = [];
  const medidasTaco = {};
  const repetidos = [];
  for (const item of ibge) {
    const igual = acharNaTaco(item, taco);
    const doItem = medidas.get(item.chave) || [];
    if (igual) {
      repetidos.push([item.nome, igual.t.nome, igual.motivo]);
      if (doItem.length && !medidasTaco[igual.t.id]) medidasTaco[igual.t.id] = doItem.slice(0, 8);
      continue;
    }
    novos.push({
      id: item.id,
      n: item.nome,
      c: item.grupo,
      k: COLUNAS.map((c) => (item.v[c] === undefined ? null : item.v[c])),
      m: doItem.slice(0, 8),
    });
  }
  // 2ª passada: alimentos da TACO que ainda não têm medida caseira recebem as do alimento do IBGE com o mesmo nome
  // principal (a medida depende do alimento: colher de sopa de arroz ≠ de feijão), com calorias na mesma faixa.
  const candidatos = ibge
    .filter((i) => (medidas.get(i.chave) || []).length)
    .map((i) => ({ i, mp: principais(i.nome), pp: preparos(i.nome), lista: medidas.get(i.chave) }))
    .filter((c) => c.mp.size);
  let extras = 0;
  const amostraExtras = [];
  for (const t of taco) {
    if (medidasTaco[t.id]) continue;
    let melhor = null;
    for (const c of candidatos) {
      const j = jaccard(c.mp, t.principais);
      const casa = j >= 0.6 || (subconjunto(c.mp, t.principais) && c.mp.size >= 1);
      // o alimento tem de começar igual ("Suco" não vale para "Limão cravo, suco"; "Leite com sabor" não vale para "Canjica")
      const primeira = (conj) => [...conj][0];
      if (!casa || primeira(c.mp) !== primeira(t.principais) || !mesmoPreparo(c.pp, t.preparos)) continue;
      const kcal = c.i.v.energia_kcal;
      if (t.kcal !== null && Math.abs(kcal - t.kcal) > Math.max(25, t.kcal * 0.35)) continue;
      const pontos = j + (t.kcal !== null ? 0.2 - Math.min(0.2, Math.abs(kcal - t.kcal) / Math.max(1, t.kcal)) : 0);
      if (!melhor || pontos > melhor.pontos) melhor = { c, pontos };
    }
    if (melhor) {
      medidasTaco[t.id] = melhor.c.lista.slice(0, 8);
      extras++;
      if (amostraExtras.length < 400) amostraExtras.push(`${t.nome}  ←  ${melhor.c.i.nome}`);
    }
  }
  console.log(`2ª passada: ${extras} alimentos da TACO ganharam medidas (total com medida: ${Object.keys(medidasTaco).length} de ${taco.length})`);
  if (revisar) {
    console.log('--- medidas ligadas pelo nome (amostra) ---');
    amostraExtras.filter((_, i) => i % 6 === 0).forEach((l) => console.log(l));
  }
  if (revisar) {
    console.log('--- descartados por já existirem na TACO (amostra) ---');
    repetidos.filter((_, i) => i % 4 === 0).forEach(([a, b, m]) => console.log(`${a}  ≈  ${b}  [${m}]`));
    console.log('--- mantidos (amostra) ---');
    novos.filter((_, i) => i % 40 === 0).forEach((n) => console.log(n.n));
  }
  gravar('ibge.json', {
    fonte: 'IBGE', regiao: 'BR',
    licenca: 'IBGE — Pesquisa de Orçamentos Familiares 2008-2009 (arquivos públicos); citar a fonte',
    colunas: COLUNAS, itens: novos, medidasTaco,
  });
  console.log(`${ibge.length} linhas do IBGE → ${novos.length} novos, ${repetidos.length} já na TACO; medidas para ${Object.keys(medidasTaco).length} alimentos da TACO`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
