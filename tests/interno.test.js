const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));

const mockDb = { consultas: [], semDiario: false };

jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockDb.consultas.push({ q, inputs: this.inputs });
      if (q.includes('FROM usuarios')) {
        return { recordset: [{ total: 12, confirmados: 9, novos24h: 2, novosDesde: 1 }] };
      }
      if (q.includes('FROM diarioRefeicoes')) {
        if (mockDb.semDiario) { const e = new Error('x'); e.number = 208; throw e; }
        return { recordset: [{ refeicoes24h: 30, ativos24h: 4 }] };
      }
      return { recordset: [] };
    }
  }
  const pool = { request: () => new Request() };
  return { sql: { DateTime2: 'DateTime2' }, poolPromise: Promise.resolve(pool) };
});

const app = require('../src/app');
const CHAVE = 'k'.repeat(40);

describe('GET /api/interno/numeros', () => {
  beforeEach(() => {
    mockDb.consultas = [];
    mockDb.semDiario = false;
    process.env.CHAVE_INTERNA = CHAVE;
  });

  it('responde 404 sem chave, com chave errada ou sem a variável configurada', async () => {
    expect((await request(app).get('/api/interno/numeros')).status).toBe(404);
    expect((await request(app).get('/api/interno/numeros').set('x-chave-interna', 'errada')).status).toBe(404);
    delete process.env.CHAVE_INTERNA;
    expect((await request(app).get('/api/interno/numeros').set('x-chave-interna', CHAVE)).status).toBe(404);
    expect(mockDb.consultas).toHaveLength(0);
  });

  it('recusa chave curta configurada no servidor', async () => {
    process.env.CHAVE_INTERNA = 'curta';
    const r = await request(app).get('/api/interno/numeros').set('x-chave-interna', 'curta');
    expect(r.status).toBe(404);
  });

  it('devolve só contagens, sem dados pessoais', async () => {
    const r = await request(app)
      .get('/api/interno/numeros?desde=2026-12-17T00:00:00Z')
      .set('x-chave-interna', CHAVE);
    expect(r.status).toBe(200);
    expect(r.body.usuarios).toEqual({ total: 12, confirmados: 9, novos24h: 2, novosDesde: 1 });
    expect(r.body.diario).toEqual({ refeicoes24h: 30, ativos24h: 4 });
    expect(JSON.stringify(r.body)).not.toMatch(/@|nome|email/i);
    const u = mockDb.consultas.find((c) => c.q.includes('FROM usuarios'));
    expect(u.inputs.desde).toEqual(new Date('2026-12-17T00:00:00Z'));
  });

  it('novosDesde é null sem o parâmetro e o diário ausente vira zero', async () => {
    mockDb.semDiario = true;
    const r = await request(app).get('/api/interno/numeros').set('x-chave-interna', CHAVE);
    expect(r.status).toBe(200);
    expect(r.body.usuarios.novosDesde).toBeNull();
    expect(r.body.diario).toEqual({ refeicoes24h: 0, ativos24h: 0 });
  });

  it('recusa "desde" inválido', async () => {
    const r = await request(app).get('/api/interno/numeros?desde=ontem').set('x-chave-interna', CHAVE);
    expect(r.status).toBe(400);
  });
});
