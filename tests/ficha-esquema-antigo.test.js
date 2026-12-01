/**
 * Banco com a tabela de itens no esquema antigo ([fich-id], quantidade_gramas) — é o de produção.
 * A quantidade escolhida tem de ser gravada e lida de volta (antes, toda ficha reabria com 100 g).
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));

const mockItens = [];
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockConsultas.push(q);
      // o banco antigo não tem ficha_id nem quantity_g
      if (/fichaAlimentos/.test(q) && /\bficha_id\s*[,=)]|\(ficha_id|quantity_g, meal_type|WHERE ficha_id/.test(q) && !q.includes('[fich-id]')) {
        throw Object.assign(new Error("Invalid column name 'ficha_id'."), { number: 207 });
      }
      if (q.includes('INSERT INTO fichaAlimentos ([fich-id]')) {
        mockItens.push({
          food_id: this.inputs.alimento_id,
          nome_alimento: this.inputs.nome_alimento,
          quantity_g: q.includes('quantidade_gramas') ? this.inputs.quantity_g : null,
        });
        return { recordset: [], rowsAffected: [1] };
      }
      if (q.includes('FROM fichaAlimentos WHERE [fich-id]')) {
        return { recordset: mockItens.map((i) => ({ ...i, quantity_g: q.includes('COALESCE(quantidade_gramas, 100)') ? i.quantity_g ?? 100 : 100 })) };
      }
      if (q.includes('FROM tbltacoNL') || q.includes('FROM vwAlimentos')) {
        return { recordset: [{ id_alimento: '1', nome_alimento: 'Arroz-integral-cozido', energia_kcal: '124', proteina: '2,6', carboidratos: '25,8', lipideos: '1', fibra_alimentar: '2,7' }] };
      }
      if (q.includes('FROM fichaAlimentar WHERE id = @id')) return { recordset: [{ id: 9, objetivo: 'manter_saude' }] };
      return { recordset: [{ id: 9 }], rowsAffected: [1] };
    }
  }
  class Transaction {
    async begin() {}
    async commit() {}
    async rollback() {}
  }
  return {
    sql: { Int: 'Int', VarChar: 'VarChar', NVarChar: 'NVarChar', Float: 'Float', Decimal: () => 'Decimal', Request, Transaction },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const app = require('../src/app');
const auth = () => ({ Authorization: `Bearer ${jwt.sign({ id: 1, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' })}` });

beforeEach(() => {
  mockItens.length = 0;
  mockConsultas.length = 0;
});

it('grava a quantidade em quantidade_gramas e a devolve ao abrir a ficha', async () => {
  const criada = await request(app)
    .post('/api/ficha/refeicao')
    .set(auth())
    .send({ objetivo: 'manter_saude', alimentos: [{ food_id: '1', quantity_g: 80 }] });
  expect(criada.status).toBe(201);
  expect(mockItens).toEqual([{ food_id: '1', nome_alimento: 'Arroz integral cozido', quantity_g: 80 }]);

  const aberta = await request(app).get('/api/ficha/9').set(auth());
  expect(aberta.status).toBe(200);
  expect(aberta.body.alimentos[0].quantity_g).toBe(80);
});

it('dashboard também lê a quantidade guardada no esquema antigo', () => {
  const codigo = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'controllers', 'dashboardController.js'), 'utf8');
  expect(codigo).toContain('COALESCE(fa.quantidade_gramas, 100) AS quantity_g');
});
