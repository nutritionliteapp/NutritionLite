const request = require('supertest');
const app = require('../src/app');
const jwt = require('jsonwebtoken');

const fakeToken = jwt.sign({ id: 1, email: 'teste@teste.com' }, process.env.JWT_SECRET || 'fake_secret', {
  expiresIn: '1h',
});

// Mock do banco de alimentos
jest.mock('../src/config/db', () => {
  const sql = { VarChar: jest.fn(), Int: jest.fn() };
  const poolPromise = Promise.resolve({
    request: () => {
      return {
        inputs: {},
        input(key, type, value) { this.inputs[key] = value; return this; },
        async query(q) {
          if (q.includes('OBJECT_ID')) return { recordset: [{}] }; // sem a view: só a TACO
          const todos = [
            { id: 1, nome_alimento: 'banana', calorias: 89 },
            { id: 2, nome_alimento: 'maçã', calorias: 52 },
          ];
          if (q.includes('LIKE @b0')) {
            const palavra = this.inputs.b0.replace(/%/g, '');
            return { recordset: todos.filter((a) => a.nome_alimento.normalize('NFD').replace(/[^a-z]/g, '').includes(palavra)) };
          }
          if (q.includes('FROM tbltacoNL')) return { recordset: todos };
          return { recordset: [] };
        },
      };
    },
  });
  return { sql, poolPromise };
});

describe("🍎 Testes da rota /api/alimentos", () => {
  jest.setTimeout(15000);

  test("Deve listar alimentos", async () => {
    const res = await request(app)
      .get("/api/alimentos/")
      .set('Authorization', `Bearer ${fakeToken}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test("Deve buscar um alimento específico", async () => {
    const res = await request(app)
      .get("/api/alimentos/buscar?nome=banana")
      .set('Authorization', `Bearer ${fakeToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('nome_alimento', 'banana');
  });
});
