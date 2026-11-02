/**
 * ANSES-CIQUAL 2020 (França/Europa; Licence Ouverte Etalab — citar ANSES) → data/alimentos/ciqual.json
 *
 *   node scripts/dados-alimentos/gerar-ciqual.js --entrada <pasta com alim_*.xml, compo_*.xml, const_*.xml, alim_grp_*.xml>
 *
 * Baixar (XML): https://ciqual.anses.fr/cms/sites/default/files/inline-files/XML_2020_07_07.zip
 * Nomes em inglês (alim_nom_eng) na tela e em francês em "nome_original".
 */
const fs = require('fs');
const path = require('path');
const { COLUNAS, numero, gravar, argumento } = require('./comum');
const { pontuar } = require('./popularidade');

const entrada = argumento('entrada');
if (!entrada) { console.error('Informe --entrada <pasta dos XML do Ciqual>'); process.exit(1); }
const ler = (prefixo) => {
  const nome = fs.readdirSync(entrada).find((n) => n.startsWith(prefixo) && n.endsWith('.xml'));
  return new TextDecoder('windows-1252').decode(fs.readFileSync(path.join(entrada, nome)));
};
const campo = (bloco, tag) => {
  const m = bloco.match(new RegExp(`<${tag}>([^]*?)</${tag}>`, 'i'));
  return m ? m[1].trim() : '';
};
const blocos = (xml, tag) => xml.match(new RegExp(`<${tag}>[^]*?</${tag}>`, 'g')) || [];

// const_code do Ciqual → coluna (o 1º da lista que tiver valor)
const MAPA = {
  umidade: [400], energia_kcal: [328, 333], energia_kj: [327, 332], proteina: [25000, 25003], lipideos: [40000],
  colesterol: [75100], carboidratos: [31000], fibra_alimentar: [34100], cinzas: [10000], calcio: [10200],
  magnesio: [10120], manganes: [10251], fosforo: [10150], ferro: [10260], sodio: [10110], potassio: [10190],
  cobre: [10290], zinco: [10300], retinol: [51200], tiamina: [56100], riboflavina: [56200], piridoxina: [56500],
  niacina: [56310], vitamina_C: [55100],
};

/** "1140", "0,5", "< 0,5" (→ 0), "traces" (→ 0), "-" (→ nulo). */
function teor(txt) {
  const t = String(txt || '').trim().toLowerCase();
  if (!t || t === '-') return null;
  if (t === 'traces' || t.startsWith('<')) return 0;
  return numero(t.replace(',', '.'));
}

const grupos = new Map();
for (const g of blocos(ler('alim_grp'), 'ALIM_GRP')) {
  const cod = campo(g, 'alim_grp_code');
  if (!grupos.has(cod)) grupos.set(cod, campo(g, 'alim_grp_nom_eng'));
}

const compo = new Map(); // alim_code -> { const_code: valor }
for (const c of blocos(ler('compo'), 'COMPO')) {
  const alim = campo(c, 'alim_code');
  const valor = teor(campo(c, 'teneur'));
  if (valor === null) continue;
  if (!compo.has(alim)) compo.set(alim, {});
  compo.get(alim)[campo(c, 'const_code')] = valor;
}

/** Sem a energia publicada (vários sucos e bebidas alcoólicas): Reg. UE 1169/2011, anexo XIV (4/4/9/2/7/2,4/3 kcal por g). */
function energiaCalculada(v) {
  const g = (c) => v[c] || 0;
  const proteina = v[25000] !== undefined ? v[25000] : v[25003];
  if (proteina === undefined && v[31000] === undefined && v[40000] === undefined && v[60000] === undefined) return null;
  return Math.round(((proteina || 0) * 4 + g(31000) * 4 + g(40000) * 9 + g(34100) * 2 + g(60000) * 7 + g(34000) * 2.4 + g(65000) * 3) * 10) / 10;
}

const itens = [];
for (const a of blocos(ler('alim_20'), 'ALIM')) {
  const cod = campo(a, 'alim_code');
  const nomeEn = campo(a, 'alim_nom_eng');
  const nomeFr = campo(a, 'alim_nom_fr');
  const v = compo.get(cod) || {};
  const k = COLUNAS.map((col) => {
    for (const c of MAPA[col]) if (v[c] !== undefined) return v[c];
    return null;
  });
  const iKcal = COLUNAS.indexOf('energia_kcal');
  const iKj = COLUNAS.indexOf('energia_kj');
  if (k[iKcal] === null) {
    k[iKcal] = energiaCalculada(v);
    if (k[iKcal] !== null && k[iKj] === null) k[iKj] = Math.round(k[iKcal] * 4.184);
  }
  // Sem energia, ou "0 kcal" sem nenhum macronutriente medido (ex.: trigo cru, baunilha): não há informação útil.
  const semMacros = ['proteina', 'lipideos', 'carboidratos'].every((m) => k[COLUNAS.indexOf(m)] === null);
  if (!nomeEn || k[iKcal] === null || (k[iKcal] === 0 && semMacros)) continue;
  itens.push({ id: 'EU' + cod, n: nomeEn, o: nomeFr || null, c: grupos.get(campo(a, 'alim_grp_code')) || null, k, m: [], p: pontuar({ nome: nomeEn, categoria: grupos.get(campo(a, 'alim_grp_code')) || null, temMedidas: false }) });
}

gravar('ciqual.json', { fonte: 'CIQUAL', regiao: 'EU', licenca: 'Licence Ouverte Etalab — ANSES-CIQUAL, tabela 2020', colunas: COLUNAS, itens });
console.log(`${itens.length} alimentos`);
