/** Busca de alimentos: palavras em qualquer ordem, sem acento, hífen = espaço, plural, região e fallback sem a view. */
process.env.NODE_ENV = 'test';

let mockTemView = false;
let mockTemPopularidade = false;
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockConsultas.push({ q, inputs: { ...this.inputs } });
      if (q.includes('OBJECT_ID')) return { recordset: [{ vw_alimentos_id: mockTemView ? 123 : null, vw_popularidade: mockTemPopularidade ? 1 : null }] };
      return { recordset: [{ id_alimento: '1', nome_alimento: 'Arroz-cozido' }] };
    }
  }
  return { sql: { VarChar: 'VarChar' }, poolPromise: Promise.resolve({ request: () => new Request() }) };
});

const base = require('../src/services/alimentosBase');

beforeEach(() => {
  mockConsultas.length = 0;
  mockTemView = false;
  mockTemPopularidade = false;
  base._test.resetar();
});

describe('normalização e palavras', () => {
  it('tira acento, caixa e pontuação; hífen vira espaço', () => {
    expect(base.normalizar('Músculo-Açaí, Cozido!')).toBe('musculo acai cozido');
  });

  it('separa em palavras e ignora "de/da/do" e repetidas', () => {
    expect(base.palavrasDaBusca('Pão de queijo  queijo')).toEqual(['pao', 'queij']);
  });

  it('plural vira singular (feijões → feija, ovos → ovo, bananas → banan, pães → pao; o/a final cai para casar gênero)', () => {
    expect(base.palavrasDaBusca('feijões ovos bananas pães')).toEqual(['feija', 'ovo', 'banan', 'pao']);
  });

  it('casa o gênero: bovino/bovina e cozido/cozida viram a mesma raiz', () => {
    expect(base.palavrasDaBusca('bovino')).toEqual(base.palavrasDaBusca('bovina'));
    expect(base.palavrasDaBusca('cozidos')).toEqual(base.palavrasDaBusca('cozida'));
    expect(base.palavrasDaBusca('arroz leite')).toEqual(['arroz', 'leite']); // sem o/a final: intactas
  });

  it('não corta palavras curtas legítimas nem números', () => {
    expect(base.palavrasDaBusca('2 ovo')).toEqual(['2', 'ovo']);
    expect(base.palavrasDaBusca('gás')).toEqual(['gas']);
  });

  it('no máximo 5 palavras (protege a consulta)', () => {
    expect(base.palavrasDaBusca('a1 b2 c3 d4 e5 f6 g7')).toHaveLength(5);
  });

  it('sinônimos populares: macaxeira = mandioca, mussarela = mozarela, bolacha = biscoito, espaguete = macarrao', () => {
    expect(base.palavrasDaBusca('macaxeira')).toEqual(base.palavrasDaBusca('mandioca'));
    expect(base.palavrasDaBusca('mussarela')).toEqual(base.palavrasDaBusca('mozarela'));
    expect(base.palavrasDaBusca('bolachas')).toEqual(base.palavrasDaBusca('biscoito'));
    expect(base.palavrasDaBusca('espaguete')).toEqual(base.palavrasDaBusca('macarrão'));
  });

  it('busca vazia ou só de palavras vazias não gera consulta', () => {
    expect(base.montarBusca('')).toBeNull();
    expect(base.montarBusca('de da do')).toBeNull();
  });
});

describe('montarBusca', () => {
  it('exige TODAS as palavras, em qualquer ordem, ignorando acento no banco (collation CI_AI)', () => {
    const b = base.montarBusca('bovina carne');
    expect(b.where).toBe(
      'nome_alimento COLLATE Latin1_General_100_CI_AI LIKE @b0 AND nome_alimento COLLATE Latin1_General_100_CI_AI LIKE @b1'
    );
    expect(Object.fromEntries(b.params)).toMatchObject({ b0: '%bovin%', b1: '%carne%' });
  });

  it('ordena por relevância: começa com a 1ª palavra → palavra inteira → contém; depois o nome mais curto', () => {
    const b = base.montarBusca('arroz cozido');
    const tiers = ['LIKE @be', 'LIKE @bx', 'LIKE @by', 'LIKE @bc', 'THEN 0', 'LIKE @bi', 'THEN 1', 'LIKE @bh', 'LIKE @bs', 'THEN 2', 'ELSE 3'];
    let pos = -1;
    for (const parte of tiers) {
      const achou = b.order.indexOf(parte, pos + 1);
      expect(achou).toBeGreaterThan(pos);
      pos = achou;
    }
    expect(b.order.endsWith('END, LEN(nome_alimento), nome_alimento')).toBe(true);
    expect(Object.fromEntries(b.params)).toMatchObject({ be: 'arroz', bx: 'arroz-%', by: 'arroz %', bc: 'arroz,%', bi: 'arroz%', bh: '%-arroz%', bs: '% arroz%' });
  });

  it('nada do que o usuário digita vira SQL: só letras/dígitos chegam aos parâmetros', () => {
    const b = base.montarBusca("'; DROP TABLE x;-- 100%");
    for (const [, valor] of b.params) expect(valor).toMatch(/^[a-z0-9 %,-]*$/);
    expect(b.where).not.toMatch(/DROP|--|;/);
  });
});

describe('nomeLegivel / regiaoValida', () => {
  it('hífens da TACO viram espaço', () => {
    expect(base.nomeLegivel('Carne-bovina-musculo-sem-gordura-cozido')).toBe('Carne bovina musculo sem gordura cozido');
    expect(base.nomeLegivel('Chicken, breast')).toBe('Chicken, breast');
  });

  it('região desconhecida cai no Brasil; aceita minúsculas', () => {
    expect(base.regiaoValida('us')).toBe('US');
    expect(base.regiaoValida('EU')).toBe('EU');
    expect(base.regiaoValida('XX')).toBe('BR');
    expect(base.regiaoValida(undefined)).toBe('BR');
  });
});

describe('buscarPorNome', () => {
  it('sem a view (migration 009 pendente): consulta só a TACO, sem filtro de região', async () => {
    const r = await base.buscarPorNome('arroz', { colunas: 'nome_alimento', regiao: 'US' });
    expect(r.linhas).toHaveLength(1);
    const sel = mockConsultas.find((c) => c.q.includes('SELECT TOP'));
    expect(sel.q).toContain('FROM tbltacoNL');
    expect(sel.q).not.toContain('regiao');
    expect(sel.inputs.b0).toBe('%arroz%');
  });

  it('com a view: consulta vwAlimentos filtrando pela região pedida', async () => {
    mockTemView = true;
    await base.buscarPorNome('chicken', { colunas: 'nome_alimento', regiao: 'us' });
    const sel = mockConsultas.find((c) => c.q.includes('SELECT TOP'));
    expect(sel.q).toContain('FROM vwAlimentos');
    expect(sel.q).toContain('regiao = @regiao');
    expect(sel.inputs.regiao).toBe('US');
  });

  it('com a view, no empate de relevância a TACO vem antes das bases extras', async () => {
    mockTemView = true;
    await base.buscarPorNome('arroz', { colunas: 'nome_alimento' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).toContain("END, CASE WHEN fonte = 'TACO' THEN 0 ELSE 1 END, LEN(");
  });

  it('sem a view não há coluna fonte para ordenar', async () => {
    await base.buscarPorNome('arroz', { colunas: 'nome_alimento' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).not.toContain("fonte = 'TACO' THEN 0");
  });

  it('região inválida vira Brasil (não dá para pedir uma região inexistente)', async () => {
    mockTemView = true;
    await base.buscarPorNome('arroz', { colunas: 'nome_alimento', regiao: "x'; DROP" });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).inputs.regiao).toBe('BR');
  });

  it('o TOP é limitado (1..200)', async () => {
    await base.buscarPorNome('arroz', { colunas: 'nome_alimento', top: 99999 });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).toContain('TOP 200');
  });

  it('busca vazia não toca no banco', async () => {
    const r = await base.buscarPorNome('  ', { colunas: 'nome_alimento' });
    expect(r).toEqual({ linhas: [], vazia: true });
    expect(mockConsultas).toHaveLength(0);
  });

  it('a escolha da tabela é guardada (uma consulta de OBJECT_ID por janela, não por busca)', async () => {
    await base.buscarPorNome('arroz', { colunas: 'nome_alimento' });
    await base.buscarPorNome('feijao', { colunas: 'nome_alimento' });
    expect(mockConsultas.filter((c) => c.q.includes('OBJECT_ID'))).toHaveLength(1);
  });
});

describe('telas (código-fonte)', () => {
  const ler = (arq) => require('fs').readFileSync(require('path').join(__dirname, '..', arq), 'utf8');

  it('taco.js: nome legível usa a regex de espaços intacta (a barra não pode se perder) e só mexe em nomes da TACO', () => {
    const js = ler('public/scripts/taco.js');
    expect(js).toContain(String.raw`.replace(/\s+/g, ' ')`);
    expect(js).toContain("item.fonte && item.fonte !== 'TACO'");
  });

  it('taco.js e diario.js mandam a região escolhida e guardam a escolha no aparelho', () => {
    for (const arq of ['public/scripts/taco.js', 'public/scripts/diario.js']) {
      const js = ler(arq);
      expect(js).toContain('regiao=');
      expect(js).toContain("'nl-regiao'");
      expect(js).toContain('/api/alimentos/regioes');
    }
  });

  it('diario.js busca as medidas caseiras e calcula os gramas (n × gramas da medida)', () => {
    const js = ler('public/scripts/diario.js');
    expect(js).toContain('/api/alimentos/medidas/');
    expect(js).toContain('p.qtdMedida * medida.gramas');
  });

  it('as páginas têm o seletor de região', () => {
    expect(ler('src/Views/taco.html')).toContain('id="regiaoSelect"');
    expect(ler('src/Views/diario.html')).toContain('id="regiaoSelect"');
  });
});

describe('bases em inglês (EUA e Europa) e popularidade', () => {
  it('em inglês não há gênero nem sinônimos do português: "pasta" não vira "past" nem "penne" vira macarrao', () => {
    expect(base.palavrasDaBusca('pasta')).toEqual(['past']); // português: pasta/pasto
    expect(base.palavrasDaBusca('pasta', 5, { ingles: true })).toEqual(['pasta']);
    expect(base.palavrasDaBusca('penne', 5, { ingles: true })).toEqual(['penne']);
    expect(base.palavrasDaBusca('bananas', 5, { ingles: true })).toEqual(['banana']);
    expect(base.palavrasDaBusca('glass', 5, { ingles: true })).toEqual(['glass']);
  });

  it('plural do inglês no início do nome conta como palavra inteira ("Apples, raw" para "apple")', () => {
    const o = base.montarBusca('apple', { ingles: true }).order;
    for (const p of ['@bp', '@bq', '@br', '@bu']) expect(o.split('THEN 0')[0]).toContain(p);
    expect(Object.fromEntries(base.montarBusca('apple', { ingles: true }).params)).toMatchObject({ bp: 'apples,%', bq: 'apples %', br: 'applees,%', bu: 'applees %' });
  });

  it('em inglês a palavra em qualquer posição ("Fish, salmon, raw") entra no 1º nível; em português não', () => {
    expect(base.montarBusca('salmon', { ingles: true }).order.split('THEN 0')[0]).toContain('@bh');
    expect(base.montarBusca('salmao').order.split('THEN 0')[0]).not.toContain('@bh');
  });

  it('buscarPorNome usa as regras do inglês nas regiões US/EU e as do português no Brasil', async () => {
    mockTemView = true;
    await base.buscarPorNome('pasta', { colunas: 'nome_alimento', regiao: 'EU' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).inputs.b0).toBe('%pasta%');
    mockConsultas.length = 0;
    await base.buscarPorNome('pasta', { colunas: 'nome_alimento', regiao: 'BR' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).inputs.b0).toBe('%past%');
  });

  it('com a coluna popularidade (migration 011) ela desempata; sem ela a busca segue igual', async () => {
    mockTemView = true;
    mockTemPopularidade = true;
    await base.buscarPorNome('milk', { colunas: 'nome_alimento', regiao: 'US' });
    // em inglês: popularidade + bônus para o nome que começa com o termo ("Milk, whole" antes de "Yogurt, ... milk")
    const emIngles = mockConsultas.find((c) => c.q.includes('SELECT TOP')).q;
    expect(emIngles).toContain('(ISNULL(popularidade, 50) + CASE WHEN');
    expect(emIngles).toContain('THEN 25 ELSE 0 END) DESC');

    mockConsultas.length = 0;
    await base.buscarPorNome('leite', { colunas: 'nome_alimento', regiao: 'BR' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).toContain('(ISNULL(popularidade, 50)) DESC'); // sem bônus em português

    mockConsultas.length = 0;
    mockTemPopularidade = false;
    base._test.resetar();
    await base.buscarPorNome('milk', { colunas: 'nome_alimento', regiao: 'US' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).not.toContain('popularidade');
  });
});

describe('ficha (código-fonte)', () => {
  const ler = (arq) => require('fs').readFileSync(require('path').join(__dirname, '..', arq), 'utf8');

  it('a ficha manda a região, mostra a fonte e tem medidas caseiras', () => {
    const html = ler('src/Views/ficha.html');
    expect(html).toContain('id="regiaoSelect"');
    expect(html).toContain("'nl-regiao'");
    expect(html).toContain('/api/alimentos/medidas/');
    expect(html).toContain('regiao=');
    expect(html).toContain('alimento.qtdMedida * medida.gramas');
  });
});

describe('nomeParaSalvar (diário e fichas)', () => {
  it('troca hífen por espaço só nos alimentos da TACO (id numérico)', () => {
    expect(base.nomeParaSalvar('1', 'Arroz-integral-cozido')).toBe('Arroz integral cozido');
    expect(base.nomeParaSalvar(10, 'Biscoito-doce-recheado')).toBe('Biscoito doce recheado');
    expect(base.nomeParaSalvar('IBGE6400101-99', 'Couve-flor, cozido')).toBe('Couve-flor, cozido');
    expect(base.nomeParaSalvar('US1', 'Chicken breast, oven-roasted')).toBe('Chicken breast, oven-roasted');
  });
});

describe('alimentos da TACO sem valores (apareciam como 0 kcal)', () => {
  const ler = (arq) => require('fs').readFileSync(require('path').join(__dirname, '..', arq), 'utf8');

  it('a lista tem só os sem dados: iogurte de abacaxi, os dois leites e o coco verde (os sais ficam)', () => {
    expect(base.TACO_SEM_DADOS).toEqual(['450', '457', '458', '591']);
    expect(base.SQL_COM_DADOS).toBe("id_alimento NOT IN ('450', '457', '458', '591')");
  });

  it('a busca por nome os deixa de fora', async () => {
    await base.buscarPorNome('leite integral', { colunas: 'nome_alimento' });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).q).toContain(base.SQL_COM_DADOS);
  });

  it('chat, foto do diário, cardápio e recomendação também', () => {
    for (const arq of ['src/controllers/chatController.js', 'src/services/diarioRepo.js', 'src/controllers/cardapioController.js', 'src/controllers/fichaController.js']) {
      expect(ler(arq)).toContain('SQL_COM_DADOS}');
    }
  });
});

describe('leite em pó não passa na frente do leite', () => {
  const consulta = () => mockConsultas.find((c) => c.q.includes('SELECT TOP')).q;

  it('sem a palavra "pó" na busca, a versão em pó vai para depois (com e sem a view)', async () => {
    await base.buscarPorNome('leite integral', { colunas: 'nome_alimento' });
    expect(consulta()).toContain("LIKE '%-po'");
    mockConsultas.length = 0;
    mockTemView = true;
    base._test.resetar();
    await base.buscarPorNome('leite integral', { colunas: 'nome_alimento' });
    expect(consulta()).toContain("LIKE '% em po%'");
  });

  it('quem pede "leite em pó" recebe o pó normalmente', async () => {
    await base.buscarPorNome('leite em pó', { colunas: 'nome_alimento' });
    expect(consulta()).not.toContain("LIKE '%-po'");
  });
});

describe('o que se come no dia a dia vem primeiro', () => {
  const buscar = async (termo, regiao) => {
    await base.buscarPorNome(termo, { colunas: 'id_alimento, nome_alimento', regiao });
    return mockConsultas.at(-1).q;
  };

  it('palavra sozinha, com plural e acento: os preferidos abrem o ORDER BY', async () => {
    expect(base.doDiaADia('Feijões')[0]).toBe('Feijao-carioca-cozido');
    expect(base.doDiaADia('café')).toEqual(['Cafe-infusao-10%']);
    expect(await buscar('arroz')).toContain("ORDER BY CASE nome_alimento WHEN 'Arroz-tipo-1-cozido' THEN 0");
  });

  it('com mais palavras, ou fora do Brasil, a ordem normal vale', async () => {
    expect(base.doDiaADia('arroz cru')).toEqual([]);
    expect(base.doDiaADia('abacate')).toEqual([]);
    expect(await buscar('arroz', 'US')).not.toContain('CASE nome_alimento WHEN');
  });
});
