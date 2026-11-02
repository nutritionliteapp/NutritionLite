/** Card "Treino de hoje": gasto dos treinos registrados no WorkoutLite (schema treino do mesmo banco). */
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
}));

let mockManipulador = () => ({ recordset: [] });
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) { mockConsultas.push({ q, inputs: { ...this.inputs } }); return mockManipulador(q); }
  }
  return { sql: { Int: 'Int', VarChar: 'VarChar' }, poolPromise: Promise.resolve({ request: () => new Request() }) };
});

const app = require('../src/app');
const token = () => jwt.sign({ id: 7, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' });

beforeEach(() => { mockConsultas.length = 0; });

describe('GET /api/treino/hoje', () => {
  it('exige login', async () => {
    expect((await request(app).get('/api/treino/hoje')).status).toBe(401);
  });

  it('soma as sessões do dia do próprio usuário', async () => {
    mockManipulador = () => ({ recordset: [{ sessoes: 2, minutos: 80, kcal: 612.4, kcal_liquida: 498.6 }] });
    const r = await request(app).get('/api/treino/hoje').set('Authorization', `Bearer ${token()}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ disponivel: true, url: 'http://localhost:3001', sessoes: 2, minutos: 80, kcal: 612, kcal_liquida: 499 });
    expect(mockConsultas[0].inputs.id).toBe(7);
    expect(mockConsultas[0].q).toContain('FROM treino.sessoes');
  });

  it('sem o WorkoutLite neste banco: disponivel false', async () => {
    mockManipulador = () => { throw Object.assign(new Error("Invalid object name 'treino.sessoes'."), { number: 208 }); };
    const r = await request(app).get('/api/treino/hoje').set('Authorization', `Bearer ${token()}`);
    expect(r.status).toBe(200);
    expect(r.body.disponivel).toBe(false);
  });
});
