/** Bases extras de alimentos (IBGE, USDA, CIQUAL): integridade dos dados gerados e do importador. */
const fs = require('fs');
const path = require('path');
const { formatar, montarLinhas, montarMedidas, ARQUIVOS } = require('../scripts/importar-alimentos');

const PASTA = path.join(__dirname, '..', 'data', 'alimentos');
const bases = Object.fromEntries(Object.entries(ARQUIVOS).map(([nome, arq]) => [nome, JSON.parse(fs.readFileSync(path.join(PASTA, arq), 'utf8'))]));
const COLUNAS_TACO = [
  'umidade', 'energia_kcal', 'energia_kj', 'proteina', 'lipideos', 'colesterol', 'carboidratos', 'fibra_alimentar', 'cinzas', 'calcio',
  'magnesio', 'manganes', 'fosforo', 'ferro', 'sodio', 'potassio', 'cobre', 'zinco', 'retinol', 'tiamina', 'riboflavina', 'piridoxina',
  'niacina', 'vitamina_C',
];

describe('formatação (igual à da TACO: texto com vírgula decimal)', () => {
  it('ponto vira vírgula; vazio continua vazio', () => {
    expect(formatar(12.5)).toBe('12,5');
    expect(formatar(130)).toBe('130');
    expect(formatar(0)).toBe('0');
    expect(formatar(null)).toBeNull();
    expect(formatar(undefined)).toBeNull();
  });
});

describe.each(Object.keys(bases))('base %s', (nome) => {
  const dados = bases[nome];
  const idx = Object.fromEntries(dados.colunas.map((c, i) => [c, i]));

  it('usa exatamente as colunas da tbltacoNL, na ordem combinada', () => {
    expect(dados.colunas).toEqual(COLUNAS_TACO);
  });

  it('tem fonte, região e licença/citação', () => {
    expect(dados.fonte).toMatch(/^[A-Z]{3,12}$/);
    expect(['BR', 'US', 'EU']).toContain(dados.regiao);
    expect(String(dados.licenca).length).toBeGreaterThan(10);
  });

  it('ids únicos, com prefixo da base (nunca colidem com os números da TACO) e cabendo na coluna', () => {
    const ids = dados.itens.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^(IBGE|US|EU)[0-9-]+$/);
      expect(id.length).toBeLessThanOrEqual(50); // diarioRefeicoes.alimento_id é varchar(50)
    }
  });

  it('todo alimento tem nome, energia válida e nutrientes alinhados às colunas', () => {
    for (const i of dados.itens) {
      expect(String(i.n).trim().length).toBeGreaterThan(1);
      expect(i.n.length).toBeLessThanOrEqual(255);
      expect(i.k).toHaveLength(dados.colunas.length);
      const kcal = i.k[idx.energia_kcal];
      expect(typeof kcal).toBe('number');
      expect(kcal).toBeGreaterThanOrEqual(0);
      expect(kcal).toBeLessThanOrEqual(950); // nada passa de ~900 kcal/100 g (gordura pura)
    }
  });

  it('macros coerentes: proteína + gordura + carboidrato não passam de 110 g por 100 g', () => {
    for (const i of dados.itens) {
      const soma = (i.k[idx.proteina] || 0) + (i.k[idx.lipideos] || 0) + (i.k[idx.carboidratos] || 0);
      expect(soma).toBeLessThanOrEqual(110);
    }
  });

  it('nenhum valor negativo ou não numérico', () => {
    for (const i of dados.itens) for (const v of i.k) if (v !== null) { expect(typeof v).toBe('number'); expect(v).toBeGreaterThanOrEqual(0); }
  });

  it('medidas caseiras: descrição e gramas positivas, no máximo 8 por alimento', () => {
    for (const i of dados.itens) {
      expect(i.m.length).toBeLessThanOrEqual(8);
      for (const [descricao, gramas] of i.m) { expect(String(descricao).length).toBeGreaterThan(0); expect(gramas).toBeGreaterThan(0); }
    }
  });

  it('montarLinhas: uma linha por alimento, números com vírgula e campos da tabela', () => {
    const linhas = montarLinhas(dados);
    expect(linhas).toHaveLength(dados.itens.length);
    const l = linhas[0];
    expect(l.regiao).toBe(dados.regiao);
    expect(l.fonte).toBe(dados.fonte);
    expect(l.id_alimento).toBe(dados.itens[0].id);
    for (const c of COLUNAS_TACO) expect(l).toHaveProperty(c);
    for (const linha of linhas) for (const c of COLUNAS_TACO) if (linha[c] !== null) expect(linha[c]).toMatch(/^\d+(,\d+)?$/);
  });
});

describe('conteúdo que justifica as bases', () => {
  const procurar = (nome, re) => bases[nome].itens.filter((i) => re.test(i.n));

  it('IBGE traz o que a TACO não tem (pizza, feijoada, brigadeiro, sorvete, quinoa, granola)', () => {
    for (const re of [/^Pizza/, /^Feijoada/, /^Brigadeiro/, /^Sorvete/, /^Quinoa/, /^Granola/]) expect(procurar('ibge', re).length).toBeGreaterThan(0);
  });

  it('USDA: peito de frango assado = 165 kcal e 31 g de proteína (valores de referência)', () => {
    const [f] = procurar('usda', /^Chicken, broilers or fryers, breast, meat only, cooked, roasted/);
    expect(f.k[1]).toBe(165);
    expect(f.k[3]).toBeCloseTo(31, 0);
  });

  it('CIQUAL: banana crua com nome em inglês e original em francês', () => {
    const [f] = procurar('ciqual', /^Banana, pulp, raw/);
    expect(f.o).toMatch(/Banane/);
    expect(f.k[1]).toBeGreaterThan(80);
  });

  it('as três bases juntas somam mais de 12 mil alimentos novos', () => {
    expect(Object.values(bases).reduce((s, b) => s + b.itens.length, 0)).toBeGreaterThan(12000);
  });

  it('IBGE: não repete a TACO (nada de "Arroz integral cozido" nem "Feijão carioca cozido" de novo)', () => {
    expect(procurar('ibge', /^Arroz integral$/)).toHaveLength(0);
    expect(procurar('ibge', /^Feij[ãa]o carioca/)).toHaveLength(0);
  });

  it('medidas do IBGE também valem para alimentos da TACO (ids numéricos da TACO)', () => {
    const medidas = montarMedidas(bases.ibge);
    const daTaco = medidas.filter((m) => /^\d+$/.test(m.id_alimento));
    expect(daTaco.length).toBeGreaterThan(100);
    expect(medidas.every((m) => m.fonte === 'IBGE' && m.gramas > 0)).toBe(true);
  });
});

describe('popularidade (ordem da busca nas bases estrangeiras)', () => {
  const { pontuar } = require('../scripts/dados-alimentos/popularidade');

  it('leite integral comum vale mais que leite de ovelha, de marca ou de bebê', () => {
    const integral = pontuar({ nome: 'Milk, whole, 3.25% milkfat, with added vitamin D', categoria: 'Dairy and Egg Products', temMedidas: true });
    const ovelha = pontuar({ nome: 'Milk, sheep, fluid', categoria: 'Dairy and Egg Products', temMedidas: true });
    const bebe = pontuar({ nome: 'Babyfood, juice, apple', categoria: 'Baby Foods', temMedidas: true });
    const marca = pontuar({ nome: 'KELLOGG, KELLOGG\'S RICE KRISPIES', categoria: 'Breakfast Cereals', temMedidas: true });
    expect(integral).toBeGreaterThan(ovelha);
    expect(integral).toBeGreaterThan(marca);
    expect(ovelha).toBeGreaterThan(bebe);
  });

  it('o resultado fica sempre entre 0 e 100', () => {
    for (const nome of ['A', 'Beef, ground, 80% lean meat / 20% fat, raw', 'FAST FOODS, McDONALD\'S BIG MAC, restaurant, frozen, dried, prepared, canned, powder, mix']) {
      const p = pontuar({ nome, categoria: 'Fast Foods', temMedidas: false });
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(100);
    }
  });

  it('todos os alimentos do USDA e CIQUAL têm popularidade inteira de 0 a 100', () => {
    for (const nome of ['usda', 'ciqual']) {
      for (const i of bases[nome].itens) {
        expect(Number.isInteger(i.p)).toBe(true);
        expect(i.p).toBeGreaterThanOrEqual(0);
        expect(i.p).toBeLessThanOrEqual(100);
      }
    }
  });

  it('nos dados: alimentos básicos ficam no topo (ovo inteiro, banana crua, leite integral)', () => {
    const p = (nome, re) => bases[nome].itens.find((i) => re.test(i.n)).p;
    expect(p('usda', /^Egg, whole, raw, fresh$/)).toBeGreaterThanOrEqual(90);
    expect(p('usda', /^Bananas, raw$/)).toBeGreaterThanOrEqual(90);
    expect(p('usda', /^Milk, whole, 3\.25% milkfat, with added vitamin D$/)).toBeGreaterThan(p('usda', /^Milk, sheep, fluid$/));
    expect(p('ciqual', /^Bread \(average\)$/)).toBeGreaterThanOrEqual(80);
  });

  it('montarLinhas leva a popularidade (e nulo quando a base não calcula, como no IBGE)', () => {
    expect(montarLinhas(bases.usda)[0].popularidade).toBe(bases.usda.itens[0].p);
    expect(montarLinhas(bases.ibge)[0].popularidade).toBeNull();
  });
});

describe('migrations 010 e 011 e cobertura de medidas', () => {
  const sql = (n) => fs.readFileSync(path.join(__dirname, '..', 'migrations', n), 'utf8');

  it('011 só acrescenta a coluna popularidade e a expõe na view (TACO = NULL), sem apagar nada', () => {
    const m = sql('011_alimentos_popularidade.sql');
    expect(m).toContain('ADD popularidade TINYINT NULL');
    expect(m).toContain('CAST(NULL AS TINYINT)               AS popularidade');
    expect(m).toMatch(/COL_LENGTH\('dbo.alimentosExtra', 'popularidade'\) IS NULL/);
    expect(m).not.toMatch(/DELETE\s+FROM|DROP\s+TABLE|TRUNCATE/i);
  });

  it('a maioria dos alimentos da TACO (mais de 300 dos 597) ganhou medidas caseiras', () => {
    const daTaco = Object.keys(bases.ibge.medidasTaco).filter((id) => /^\d+$/.test(id));
    expect(daTaco.length).toBeGreaterThan(300);
  });
});
