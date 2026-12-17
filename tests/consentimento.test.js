/** Cadastro só com consentimento expresso para os dados de saúde (LGPD art. 11, I), e a data fica registrada. */
const fs = require('fs');
const path = require('path');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({ enviarEmailConfirmacao: jest.fn().mockResolvedValue(true), enviarEmail: jest.fn() }));

const mockInserts = [];
let mockSemColuna = false;
jest.mock('../src/config/db', () => ({
  sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime' },
  poolPromise: Promise.resolve({
    request: () => ({
      input() { return this; },
      async query(q) {
        if (/^\s*INSERT INTO usuarios/.test(q)) {
          if (mockSemColuna && q.includes('consentimento_saude_em')) throw Object.assign(new Error("Invalid column name 'consentimento_saude_em'"), { number: 207 });
          mockInserts.push(q);
        }
        return { recordset: [], rowsAffected: [1] };
      },
    }),
  }),
}));

const app = require('../src/app');
const novo = (extra) => ({ nome: 'Ana', email: `ana${Date.now()}${Math.random()}@exemplo.test`, senha: 'Senha1234', ...extra });
const cadastrar = (corpo) => request(app).post('/api/usuarios/cadastro').send(corpo);

beforeEach(() => { mockInserts.length = 0; mockSemColuna = false; });

describe('Consentimento para dados de saúde no cadastro', () => {
  test.each([undefined, false, 'false', 'sim'])('sem o aceite (%p) a conta não é criada', async (valor) => {
    const r = await cadastrar(novo(valor === undefined ? {} : { consentimento_saude: valor }));
    expect(r.status).toBe(400);
    expect(r.body.mensagem).toMatch(/consentimento|autoriz/i);
    expect(mockInserts).toHaveLength(0);
  });

  test('com o aceite, a conta é criada e a data do aceite é gravada', async () => {
    const r = await cadastrar(novo({ consentimento_saude: true }));
    expect(r.status).toBe(201);
    expect(mockInserts[0]).toContain('consentimento_saude_em');
  });

  test('banco ainda sem a coluna (migration 014 não aplicada): o cadastro continua funcionando', async () => {
    mockSemColuna = true;
    const r = await cadastrar(novo({ consentimento_saude: true }));
    expect(r.status).toBe(201);
    expect(mockInserts).toHaveLength(1);
  });

  test('a tela tem a caixa obrigatória, enviada junto, e o login social também pede o aceite', () => {
    const html = fs.readFileSync(path.join(__dirname, '../src/Views/login.html'), 'utf8');
    expect(html).toMatch(/<input[^>]*id="cad-consentimento"[^>]*required/);
    expect(html).toContain('consentimento_saude: form.elements.consentimento.checked');
    expect(html).toMatch(/data-pede-consentimento/);
  });

  test('a migration existe e não mexe em contas antigas', () => {
    const sql = fs.readFileSync(path.join(__dirname, '../migrations/014_consentimento_saude.sql'), 'utf8');
    expect(sql).toMatch(/ADD consentimento_saude_em DATETIME2 NULL/);
    expect(sql).not.toMatch(/UPDATE|DELETE/i);
  });
});
