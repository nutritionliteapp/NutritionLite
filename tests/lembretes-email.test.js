const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

const mockEmail = {
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
  enviarLembreteConfirmacao: jest.fn().mockResolvedValue(true),
  enviarLembreteVolta: jest.fn().mockResolvedValue(true),
};
jest.mock('../src/utils/emailService', () => mockEmail);

const mockDb = { consultas: [], semColunas: false, pendentes: [], parados: [] };

jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockDb.consultas.push({ q, inputs: this.inputs });
      if (q.includes('aceita_lembretes, 1) = 1') && mockDb.semColunas) {
        const e = new Error('Invalid column'); e.number = 207; throw e;
      }
      if (q.includes('email_confirmado = 0 OR u.email_confirmado IS NULL')) return { recordset: mockDb.pendentes };
      if (q.includes('CROSS APPLY')) return { recordset: mockDb.parados };
      return { recordset: [], rowsAffected: [1] };
    }
  }
  const pool = { request: () => new Request() };
  return { sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime', DateTime2: 'DateTime2' }, poolPromise: Promise.resolve(pool) };
});

const app = require('../src/app');
const { tokenParar } = require('../src/controllers/internoController');
const CHAVE = 'k'.repeat(40);

describe('lembretes por e-mail', () => {
  beforeEach(() => {
    process.env.CHAVE_INTERNA = CHAVE;
    mockDb.consultas = [];
    mockDb.semColunas = false;
    mockDb.pendentes = [{ id: 1, nome: 'Ana', email: 'ana@exemplo.com' }];
    mockDb.parados = [{ id: 2, nome: 'Bia', email: 'bia@exemplo.com', dias: 12 }];
    jest.clearAllMocks();
  });

  it('exige a chave interna', async () => {
    const r = await request(app).post('/api/interno/lembretes');
    expect(r.status).toBe(404);
    expect(mockEmail.enviarLembreteVolta).not.toHaveBeenCalled();
  });

  it('simular só conta, não manda nada', async () => {
    const r = await request(app).post('/api/interno/lembretes?simular=1').set('x-chave-interna', CHAVE);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ simulado: true, confirmacao: { candidatos: 1, enviados: 0 }, volta: { candidatos: 1, enviados: 0 }, falhas: 0 });
    expect(mockEmail.enviarLembreteConfirmacao).not.toHaveBeenCalled();
    expect(mockEmail.enviarLembreteVolta).not.toHaveBeenCalled();
  });

  it('manda os dois tipos, marca o envio e não devolve dados pessoais', async () => {
    const r = await request(app).post('/api/interno/lembretes').set('x-chave-interna', CHAVE);
    expect(r.status).toBe(200);
    expect(r.body.confirmacao.enviados).toBe(1);
    expect(r.body.volta.enviados).toBe(1);
    expect(JSON.stringify(r.body)).not.toMatch(/@|Ana|Bia/);
    const [emailA, nomeA, token, linkA] = mockEmail.enviarLembreteConfirmacao.mock.calls[0];
    expect(emailA).toBe('ana@exemplo.com');
    expect(nomeA).toBe('Ana');
    expect(token).toEqual(expect.any(String));
    expect(linkA).toContain(`u=1&t=${tokenParar(1)}`);
    expect(mockEmail.enviarLembreteVolta).toHaveBeenCalledWith('bia@exemplo.com', 'Bia', 12, expect.stringContaining('u=2&t='));
    const marcados = mockDb.consultas.filter((c) => c.q.includes('lembretes_enviados = ISNULL(lembretes_enviados, 0) + 1'));
    expect(marcados.map((c) => c.inputs.id)).toEqual([1, 2]);
  });

  it('respeita os limites: 1 por semana, 3 no total e quem pediu para parar', async () => {
    await request(app).post('/api/interno/lembretes?simular=1').set('x-chave-interna', CHAVE);
    const busca = mockDb.consultas.filter((c) => c.q.includes('TOP (@limite)'));
    expect(busca).toHaveLength(2);
    for (const c of busca) {
      expect(c.q).toContain('ISNULL(u.aceita_lembretes, 1) = 1');
      expect(c.q).toContain('ISNULL(u.lembretes_enviados, 0) < 3');
      expect(c.q).toContain('DATEADD(day, -7, SYSUTCDATETIME())');
      expect(c.inputs.limite).toBe(50);
    }
  });

  it('falha de envio não marca como enviado', async () => {
    mockEmail.enviarLembreteVolta.mockRejectedValueOnce(new Error('smtp'));
    const r = await request(app).post('/api/interno/lembretes').set('x-chave-interna', CHAVE);
    expect(r.body.falhas).toBe(1);
    expect(r.body.volta.enviados).toBe(0);
    const marcados = mockDb.consultas.filter((c) => c.q.includes('lembretes_enviados = ISNULL'));
    expect(marcados.map((c) => c.inputs.id)).toEqual([1]);
  });

  it('sem a migração 015 responde 503 e não manda nada', async () => {
    mockDb.semColunas = true;
    const r = await request(app).post('/api/interno/lembretes').set('x-chave-interna', CHAVE);
    expect(r.status).toBe(503);
    expect(r.body.erro).toMatch(/015/);
    expect(mockEmail.enviarLembreteConfirmacao).not.toHaveBeenCalled();
  });

  it('link de parar funciona só com a assinatura certa', async () => {
    const ruim = await request(app).get('/api/interno/parar-lembretes?u=2&t=errado');
    expect(ruim.status).toBe(400);
    const bom = await request(app).get(`/api/interno/parar-lembretes?u=2&t=${tokenParar(2)}`);
    expect(bom.status).toBe(200);
    expect(bom.text).toContain('sem mais lembretes');
    const upd = mockDb.consultas.find((c) => c.q.includes('SET aceita_lembretes = 0'));
    expect(upd.inputs.id).toBe(2);
  });
});
