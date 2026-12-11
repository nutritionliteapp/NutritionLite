/*
 * "Monte seu prato" (landing): os valores dos alimentos no script precisam ser os da Tabela TACO do projeto
 * (documents/tbltacoNL.csv, por 100 g). Nada de número inventado numa demonstração pública.
 */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');

// O CSV mistura bytes simples e UTF-16: lê como latin1 e tira os NUL
const linhas = fs
  .readFileSync(path.join(raiz, 'documents/tbltacoNL.csv'))
  .toString('latin1')
  .replace(/\0/g, '')
  .split(/\r?\n/)
  .map((l) => l.replace(/^"|"$/g, ''))
  .filter((l) => /^\d+\t/.test(l))
  .map((l) => l.split('\t').map((s) => s.trim()));

const num = (s) => Number(String(s).replace(',', '.'));
// colunas: 0 id | 1 nome | 2 umidade | 3 kcal | 4 kJ | 5 proteína | 6 lipídeos | 7 colesterol | 8 carboidrato | 9 fibra
const MAPA = {
  arroz: 'Arroz-tipo-1-cozido',
  feijao: 'Feijao-carioca-cozido',
  frango: 'Frango-peito-sem-pele-grelhado',
  ovo: 'Ovo-de-galinha-inteiro-cozido/10minutos',
  banana: 'Banana-prata-crua',
  batata: 'Batata-doce-cozida',
  aveia: 'Aveia-flocos-crua',
  iogurte: 'Iogurte-natural',
  alface: 'Alface-crespa-crua',
  tomate: 'Tomate-com-semente-cru',
  abacate: 'Abacate-cru',
  queijo: 'Queijo-minas-frescal',
};

describe('Landing: "Monte seu prato" usa os valores reais da Tabela TACO', () => {
  const js = fs.readFileSync(path.join(raiz, 'public/scripts/landing-prato.js'), 'utf8');

  test('o CSV da TACO foi lido', () => {
    expect(linhas.length).toBeGreaterThan(500);
  });

  test.each(Object.entries(MAPA))('%s bate com a linha da TACO', (id, nome) => {
    const m = js.match(new RegExp(`id: '${id}'[^}]*k: ([\\d.]+), p: ([\\d.]+), c: ([\\d.]+), l: ([\\d.]+)`));
    expect(m).not.toBeNull();
    const linha = linhas.find((c) => c[1] === nome);
    expect(linha).toBeDefined();
    expect([Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]).toEqual([num(linha[3]), num(linha[5]), num(linha[8]), num(linha[6])]);
  });

  test('todos os alimentos do script estão no mapa (nenhum sem conferência)', () => {
    const ids = [...js.matchAll(/id: '([a-z]+)'/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual(Object.keys(MAPA).sort());
  });
});
