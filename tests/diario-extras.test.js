/**
 * Atalhos do diário (recentes, copiar, editar, água, refeições salvas) e páginas abertas
 * (tabela de calorias, calculadora, robots.txt e sitemap.xml). Banco simulado.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

let mockResposta = () => ({ recordset: [], rowsAffected: [1] });
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  const pedido = () => {
    const entradas = {};
    const p = {
      input: (nome, tipo, valor) => { entradas[nome] = valor === undefined ? tipo : valor; return p; },
      query: async (q) => { mockConsultas.push({ q, entradas }); return mockResposta(q, entradas); },
    };
    return p;
  };
  return { sql: new Proxy({}, { get: () => () => 'tipo' }), poolPromise: Promise.resolve({ request: pedido }) };
});

const app = require('../src/app');
const taco = require('../src/services/tacoPublica');

const token = jwt.sign({ id: 7, email: 'a@exemplo.test' }, process.env.JWT_SECRET);
const auth = (r) => r.set('Authorization', `Bearer ${token}`);
const hoje = require('../src/services/diarioRepo').hojeBrasilia();

beforeEach(() => {
  mockConsultas.length = 0;
  mockResposta = () => ({ recordset: [], rowsAffected: [1] });
});

describe('Atalhos do diário', () => {
  test.each([
    ['get', '/api/diario/recentes'],
    ['post', '/api/diario/copiar'],
    ['put', '/api/diario/3'],
    ['get', '/api/diario/agua'],
    ['put', '/api/diario/agua'],
    ['get', '/api/diario/salvas'],
    ['post', '/api/diario/salvas'],
    ['delete', '/api/diario/salvas/3'],
  ])('%s %s exige login', async (metodo, url) => {
    expect((await request(app)[metodo](url)).status).toBe(401);
  });

  test('recentes: sem repetir, só do próprio usuário, e item fora da TACO volta com estimativa por 100 g', async () => {
    mockResposta = () => ({
      recordset: [
        { nome_alimento: 'Arroz cozido', alimento_id: '3', quantidade_g: 200, kcal: 256 },
        { nome_alimento: 'Arroz cozido', alimento_id: '3', quantidade_g: 100, kcal: 128 },
        { nome_alimento: 'Bolo da casa', alimento_id: null, quantidade_g: 50, kcal: 150, proteina: 3, carboidratos: 20, gordura: 7, fibra: 1 },
      ],
    });
    const r = await auth(request(app).get('/api/diario/recentes'));
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(2);
    expect(r.body[0]).toMatchObject({ alimento_id: '3', quantidade_g: 200, estimativa_100g: null });
    expect(r.body[1].estimativa_100g).toMatchObject({ kcal: 300, proteina: 6 });
    expect(mockConsultas[0].entradas.id).toBe(7);
  });

  test('editar: valida a quantidade e filtra pelo dono', async () => {
    expect((await auth(request(app).put('/api/diario/3')).send({ quantidade_g: -1 })).status).toBe(400);
    const r = await auth(request(app).put('/api/diario/3')).send({ quantidade_g: 150 });
    expect(r.status).toBe(200);
    const c = mockConsultas.find((x) => x.q.includes('UPDATE diarioRefeicoes'));
    expect(c.q).toContain('usuario_id = @usuario_id');
    expect(c.entradas).toMatchObject({ id: 3, usuario_id: 7, q: 150 });
    mockResposta = () => ({ recordset: [], rowsAffected: [0] });
    expect((await auth(request(app).put('/api/diario/9')).send({ quantidade_g: 150 })).status).toBe(404);
  });

  test('copiar: recusa datas ruins, mesmo dia e futuro; sem nada para copiar responde 404', async () => {
    const copiar = (corpo) => auth(request(app).post('/api/diario/copiar')).send(corpo);
    expect((await copiar({ de: 'x', para: hoje, refeicao: 'almoco' })).status).toBe(400);
    expect((await copiar({ de: hoje, para: hoje, refeicao: 'almoco' })).status).toBe(400);
    expect((await copiar({ de: hoje, para: '2999-01-01', refeicao: 'almoco' })).status).toBe(400);
    expect((await copiar({ de: '2026-01-01', para: '2026-01-02', refeicao: 'x' })).status).toBe(400);
    mockResposta = () => ({ recordset: [], rowsAffected: [0] });
    expect((await copiar({ de: '2026-01-01', para: '2026-01-02', refeicao: 'almoco' })).status).toBe(404);
  });

  test('água: só números inteiros de 0 a 30', async () => {
    const salvar = (copos) => auth(request(app).put('/api/diario/agua')).send({ data: hoje, copos });
    expect((await salvar(-1)).status).toBe(400);
    expect((await salvar(31)).status).toBe(400);
    expect((await salvar('3')).status).toBe(400);
    expect((await salvar(3)).status).toBe(200);
  });

  test('antes da migração (tabela ausente), água e salvas respondem 503 sem quebrar', async () => {
    mockResposta = () => { const e = new Error("Invalid object name 'diarioAgua'."); e.number = 208; throw e; };
    for (const url of ['/api/diario/agua', '/api/diario/salvas']) {
      const r = await auth(request(app).get(url));
      expect(r.status).toBe(503);
      expect(r.body.migracao_pendente).toBe(true);
    }
  });

  test('salvar refeição: o conteúdo vem do banco, não do navegador', async () => {
    mockResposta = (q) => {
      if (q.includes('COUNT(*)')) return { recordset: [{ n: 0 }] };
      if (q.includes('FROM diarioRefeicoes')) return { recordset: [{ nome_alimento: 'Feijão', alimento_id: '9', quantidade_g: 100, kcal: 76 }] };
      return { recordset: [], rowsAffected: [1] };
    };
    const r = await auth(request(app).post('/api/diario/salvas')).send({ nome: 'Almoço', data: hoje, refeicao: 'almoco', itens: [{ nome: 'falso', kcal: 1 }] });
    expect(r.status).toBe(201);
    const ins = mockConsultas.find((x) => x.q.includes('INSERT INTO refeicoesSalvas'));
    expect(ins.entradas.itens).toContain('Feijão');
    expect(ins.entradas.itens).not.toContain('falso');
  });
});

describe('Páginas abertas', () => {
  test('a tabela pública tem os alimentos, com acento nos nomes comuns e endereço próprio', () => {
    const { lista, porSlug } = taco.carregar();
    expect(lista.length).toBeGreaterThan(500);
    expect(porSlug.size).toBe(lista.length);
    expect(lista.some((a) => a.nome.startsWith('Feijão'))).toBe(true);
    expect(lista.every((a) => /^[a-z0-9-]+$/.test(a.slug) && Number.isFinite(a.kcal))).toBe(true);
  });

  test('/alimento/:slug mostra o valor da TACO sem tocar no banco; endereço errado dá 404', async () => {
    const r = await request(app).get('/alimento/arroz-tipo-1-cozido');
    expect(r.status).toBe(200);
    expect(r.text).toContain('<strong>128</strong> kcal em 100 g');
    expect(r.text).toContain('NEPA/Unicamp');
    expect((await request(app).get('/alimento/nao-existe')).status).toBe(404);
    expect((await request(app).get('/alimentos')).text).toContain('/alimento/arroz-tipo-1-cozido');
    expect(mockConsultas).toHaveLength(0);
  });

  test('robots.txt e sitemap.xml existem e apontam um para o outro', async () => {
    const robots = await request(app).get('/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.text).toContain('/sitemap.xml');
    const mapa = await request(app).get('/sitemap.xml');
    expect(mapa.status).toBe(200);
    expect(mapa.text).toContain('/alimento/arroz-tipo-1-cozido');
    expect(mapa.text).toContain('/calculadora');
  });

  test('calculadora: calcula sem login e recusa valores impossíveis', async () => {
    const ok = await request(app).post('/api/publico/calculadora').send({ peso: 70, altura: 170, idade: 30, sexo: 'F', objetivo: 'manter_saude', nivel_atividade: 'leve' });
    expect(ok.status).toBe(200);
    expect(ok.body.kcal).toBe(Math.round((10 * 70 + 6.25 * 170 - 5 * 30 - 161) * 1.375));
    expect((await request(app).post('/api/publico/calculadora').send({ peso: 5, altura: 170, idade: 30 })).status).toBe(400);
    expect((await request(app).get('/calculadora')).status).toBe(200);
  });
});
