/** Utilidades dos geradores de dados de alimentos (rodam uma vez; o resultado vai em data/alimentos/*.json). */
const fs = require('fs');
const path = require('path');

/** Ordem fixa dos nutrientes em cada item ("k"): as mesmas colunas da tbltacoNL. */
const COLUNAS = [
  'umidade', 'energia_kcal', 'energia_kj', 'proteina', 'lipideos', 'colesterol', 'carboidratos', 'fibra_alimentar',
  'cinzas', 'calcio', 'magnesio', 'manganes', 'fosforo', 'ferro', 'sodio', 'potassio', 'cobre', 'zinco', 'retinol',
  'tiamina', 'riboflavina', 'piridoxina', 'niacina', 'vitamina_C',
];

const PASTA_SAIDA = path.join(__dirname, '..', '..', 'data', 'alimentos');

/** Número → número com no máximo 3 casas (ou null). */
function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}

/** CSV com aspas (RFC 4180) → matriz. Os arquivos do USDA têm até 36 MB: leitura direta basta. */
function lerCsv(arquivo) {
  const t = fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '');
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** CSV → lista de objetos usando a 1ª linha como cabeçalho. */
function lerCsvObjetos(arquivo) {
  const [cab, ...resto] = lerCsv(arquivo);
  return resto.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] === undefined ? '' : l[i]])));
}

function gravar(nome, dados) {
  fs.mkdirSync(PASTA_SAIDA, { recursive: true });
  const arq = path.join(PASTA_SAIDA, nome);
  fs.writeFileSync(arq, JSON.stringify(dados));
  console.log(`${nome}: ${(fs.statSync(arq).size / 1024).toFixed(0)} KB`);
}

function argumento(nome, padrao) {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao;
}

module.exports = { COLUNAS, numero, lerCsv, lerCsvObjetos, gravar, argumento, PASTA_SAIDA };
