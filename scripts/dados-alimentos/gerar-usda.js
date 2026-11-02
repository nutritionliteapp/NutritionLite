/**
 * USDA FoodData Central — SR Legacy (domínio público, CC0) → data/alimentos/usda.json
 *
 *   node scripts/dados-alimentos/gerar-usda.js --entrada <pasta com food.csv, food_nutrient.csv, ...>
 *
 * Baixar: https://fdc.nal.usda.gov/download-datasets  ("SR Legacy", CSV).
 */
const path = require('path');
const { COLUNAS, numero, lerCsvObjetos, gravar, argumento } = require('./comum');
const { pontuar } = require('./popularidade');

const entrada = argumento('entrada');
if (!entrada) { console.error('Informe --entrada <pasta do SR Legacy em CSV>'); process.exit(1); }
const f = (n) => path.join(entrada, n);

// nutrient.id do USDA → coluna (o 1º que existir vale; Atwater só entra se não houver o valor direto)
const MAPA = {
  1051: 'umidade', 1008: 'energia_kcal', 2047: 'energia_kcal', 2048: 'energia_kcal', 1062: 'energia_kj',
  1003: 'proteina', 1004: 'lipideos', 1253: 'colesterol', 1005: 'carboidratos', 1079: 'fibra_alimentar',
  1007: 'cinzas', 1087: 'calcio', 1090: 'magnesio', 1101: 'manganes', 1091: 'fosforo', 1089: 'ferro',
  1093: 'sodio', 1092: 'potassio', 1098: 'cobre', 1095: 'zinco', 1105: 'retinol', 1165: 'tiamina',
  1166: 'riboflavina', 1175: 'piridoxina', 1167: 'niacina', 1162: 'vitamina_C',
};
const PRIORIDADE = { 1008: 0, 2047: 1, 2048: 2 };

const categorias = Object.fromEntries(lerCsvObjetos(f('food_category.csv')).map((c) => [c.id, c.description]));
const unidades = Object.fromEntries(lerCsvObjetos(f('measure_unit.csv')).map((u) => [u.id, u.name]));
const alimentos = lerCsvObjetos(f('food.csv')).filter((a) => a.data_type === 'sr_legacy_food');
const porId = new Map(alimentos.map((a) => [a.fdc_id, { id: 'US' + a.fdc_id, n: a.description, c: categorias[a.food_category_id] || null, v: {}, m: [] }]));

for (const n of lerCsvObjetos(f('food_nutrient.csv'))) {
  const item = porId.get(n.fdc_id);
  const col = MAPA[n.nutrient_id];
  if (!item || !col) continue;
  const valor = numero(n.amount);
  if (valor === null) continue;
  const prio = PRIORIDADE[n.nutrient_id] ?? 0;
  if (item.v[col] === undefined || prio < item.v[col].prio) item.v[col] = { valor, prio };
}

// medidas caseiras: gram_weight vale para "amount" unidades → gramas de 1 unidade
for (const p of lerCsvObjetos(f('food_portion.csv'))) {
  const item = porId.get(p.fdc_id);
  const gramas = numero(p.gram_weight);
  const qtd = numero(p.amount) || 1;
  if (!item || !gramas || gramas <= 0) continue;
  const unidade = unidades[p.measure_unit_id] && unidades[p.measure_unit_id] !== 'undetermined' ? unidades[p.measure_unit_id] : '';
  const texto = [unidade, p.portion_description, p.modifier].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
  if (!texto) continue;
  const por1 = Math.round((gramas / qtd) * 10) / 10;
  if (!(por1 > 0)) continue; // medidas minúsculas (pitada etc.) arredondam para 0 g
  if (!item.m.some(([d, g]) => d === `1 ${texto}` && g === por1)) item.m.push([`1 ${texto}`.slice(0, 120), por1]);
}

const itens = [...porId.values()]
  .filter((i) => i.v.energia_kcal)
  .map((i) => ({ id: i.id, n: i.n, c: i.c, k: COLUNAS.map((c) => (i.v[c] ? i.v[c].valor : null)), m: i.m.slice(0, 8), p: pontuar({ nome: i.n, categoria: i.c, temMedidas: i.m.length > 0 }) }));

gravar('usda.json', { fonte: 'USDA', regiao: 'US', licenca: 'Domínio público (CC0) — USDA FoodData Central, SR Legacy (abr/2018)', colunas: COLUNAS, itens });
console.log(`${itens.length} alimentos, ${itens.filter((i) => i.m.length).length} com medidas caseiras`);
