/** Objetivo no perfil: funciona com e sem ficha, e a ficha mais nova volta a mandar. */
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));

let mockTemFicha = false;
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockConsultas.push({ q, inputs: { ...this.inputs } });
      if (q.includes('UPDATE fichaAlimentar')) return { recordset: [], rowsAffected: [mockTemFicha ? 1 : 0] };
      return { recordset: [], rowsAffected: [1] };
    }
  }
  return {
    sql: { Int: 'Int', VarChar: 'VarChar', NVarChar: 'NVarChar' },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const app = require('../src/app');

const auth = () => ({ Authorization: `Bearer ${jwt.sign({ id: 5, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' })}` });
const mudar = (objetivo) => request(app).put('/api/ficha/objetivo').set(auth()).send({ objetivo });

beforeEach(() => {
  mockTemFicha = false;
  mockConsultas.length = 0;
});

describe('PUT /api/ficha/objetivo', () => {
  it('quem ainda não tem ficha consegue escolher: o objetivo vai para as metas', async () => {
    const r = await mudar('ganhar_massa');
    expect(r.status).toBe(200);
    const grava = mockConsultas.find((c) => c.q.includes('INSERT INTO metasUsuario (usuario_id, objetivo_atual)'));
    expect(grava.inputs).toMatchObject({ usuario_id: 5, objetivo: 'ganhar_massa' });
  });

  it('com ficha: atualiza a ficha mais recente e limpa o objetivo das metas (não pode esconder a ficha)', async () => {
    mockTemFicha = true;
    const r = await mudar('perder_peso');
    expect(r.status).toBe(200);
    expect(mockConsultas.some((c) => c.q.includes('SET objetivo_atual = NULL'))).toBe(true);
    expect(mockConsultas.some((c) => c.q.includes('INSERT INTO metasUsuario'))).toBe(false);
  });

  it('objetivo fora da lista continua recusado', async () => {
    expect((await mudar('voar')).status).toBe(400);
    expect(mockConsultas).toHaveLength(0);
  });
});

describe('perfil (código-fonte)', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'Views', 'perfil.html'), 'utf8');

  it('sem objetivo salvo, a tela não finge que "Perder Gordura" está escolhido', () => {
    expect(html).toContain('Escolha um objetivo');
  });
});
