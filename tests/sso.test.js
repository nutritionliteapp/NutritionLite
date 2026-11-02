/** "Entrar com NutritionLite": autorização de apps parceiros (WorkoutLite). */
const crypto = require('crypto');
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.WORKOUTLITE_URL = 'http://localhost:3001';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock('../src/middlewares/rateLimiter', () => ({
  ...jest.requireActual('../src/middlewares/rateLimiter'),
  limiteGeral: (req, res, next) => next(),
  limiteLogin: (req, res, next) => next(),
}));

let mockManipulador = () => ({ recordset: [], rowsAffected: [0] });
const mockConsultas = [];

jest.mock('../src/config/db', () => {
  class Request {
    constructor() {
      this.inputs = {};
    }
    input(k, _t, v) {
      this.inputs[k] = v;
      return this;
    }
    async query(q) {
      mockConsultas.push({ q, inputs: { ...this.inputs } });
      return mockManipulador(q, this.inputs);
    }
  }
  return {
    sql: { Int: 'Int', VarChar: 'VarChar', NVarChar: 'NVarChar', Char: () => 'Char' },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const app = require('../src/app');

const token = (id = 7) => jwt.sign({ id, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const STATE = 'abcdefghijklmnopqrstuvwxyz012345';

beforeEach(() => {
  mockConsultas.length = 0;
  process.env.WORKOUTLITE_URL = 'http://localhost:3001';
  mockManipulador = (q) =>
    q.includes('FROM usuarios') ? { recordset: [{ id: 7, email_confirmado: true }] } : { recordset: [], rowsAffected: [1] };
});

describe('GET /api/sso/apps/:app', () => {
  it('informa nome e origem do app configurado', async () => {
    const r = await request(app).get('/api/sso/apps/workoutlite');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ app: 'workoutlite', nome: 'WorkoutLite', origem: 'http://localhost:3001' });
  });

  it('app desconhecido dá 404', async () => {
    expect((await request(app).get('/api/sso/apps/outro')).status).toBe(404);
  });

  it('sem WORKOUTLITE_URL válido, o app fica indisponível (503)', async () => {
    process.env.WORKOUTLITE_URL = 'javascript:alert(1)';
    expect((await request(app).get('/api/sso/apps/workoutlite')).status).toBe(503);
  });
});

describe('POST /api/sso/autorizar', () => {
  const autorizar = (corpo, comToken = true) => {
    const req = request(app).post('/api/sso/autorizar').send(corpo);
    return comToken ? req.set('Authorization', `Bearer ${token()}`) : req;
  };

  it('exige login', async () => {
    expect((await autorizar({ app: 'workoutlite', state: STATE }, false)).status).toBe(401);
  });

  it('recusa state ausente/curto e app desconhecido', async () => {
    expect((await autorizar({ app: 'workoutlite', state: 'curto' })).status).toBe(400);
    expect((await autorizar({ app: 'workoutlite' })).status).toBe(400);
    expect((await autorizar({ app: 'evil', state: STATE })).status).toBe(400);
  });

  it('gera código de uso único, guarda só o hash e volta para o endereço FIXO do app', async () => {
    const r = await autorizar({ app: 'workoutlite', state: STATE });
    expect(r.status).toBe(200);

    const destino = new URL(r.body.redirect);
    expect(destino.origin).toBe('http://localhost:3001');
    expect(destino.pathname).toBe('/entrar/nutritionlite');
    expect(destino.searchParams.get('state')).toBe(STATE);
    const codigo = destino.searchParams.get('code');
    expect(codigo).toMatch(/^[a-f0-9]{64}$/);

    const insercao = mockConsultas.find((c) => c.q.includes('INSERT INTO dbo.ssoCodigos'));
    expect(insercao.inputs.hash).toBe(crypto.createHash('sha256').update(codigo).digest('hex'));
    expect(insercao.inputs.hash).not.toBe(codigo);
    expect(insercao.inputs.id).toBe(7);
    expect(insercao.inputs.app).toBe('workoutlite');
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('conta sem e-mail confirmado não autoriza (403)', async () => {
    mockManipulador = (q) => (q.includes('FROM usuarios') ? { recordset: [{ id: 7, email_confirmado: false }] } : { recordset: [] });
    expect((await autorizar({ app: 'workoutlite', state: STATE })).status).toBe(403);
  });

  it('sem a migration 008 responde 503 com instrução', async () => {
    mockManipulador = (q) => {
      if (q.includes('FROM usuarios')) return { recordset: [{ id: 7, email_confirmado: true }] };
      throw Object.assign(new Error("Invalid object name 'dbo.ssoCodigos'."), { number: 208 });
    };
    const r = await autorizar({ app: 'workoutlite', state: STATE });
    expect(r.status).toBe(503);
    expect(r.body.mensagem).toMatch(/008/);
  });
});

describe('GET /conectar', () => {
  it('serve a tela de autorização sem cache', async () => {
    const r = await request(app).get('/conectar?app=workoutlite&state=' + STATE);
    expect(r.status).toBe(200);
    expect(r.text).toContain('quer usar sua conta NutritionLite');
    expect(r.headers['cache-control']).toBe('no-store');
  });
});
