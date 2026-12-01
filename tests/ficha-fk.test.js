/** Ficha com alimentos de outras bases: a trava antiga (FK só para a TACO) vira um aviso claro, não um 500. */
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));

let mockFalhaNoItem = null;
const mockEstado = { queries: [], rollbacks: 0, commits: 0 };

jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockEstado.queries.push({ q, inputs: { ...this.inputs } });
      if (q.includes('OBJECT_ID')) return { recordset: [{ vw_alimentos_id: 1 }] };
      if (q.includes('FROM vwAlimentos') || q.includes('FROM tbltacoNL')) {
        return { recordset: [{ id_alimento: 'IBGE8500903-99', nome_alimento: 'Pizza', energia_kcal: '281', proteina: '14', carboidratos: '30', lipideos: '11', fibra_alimentar: '1' }] };
      }
      if (q.includes('INSERT INTO fichaAlimentos') && mockFalhaNoItem) throw mockFalhaNoItem;
      return { recordset: [{ id: 77 }], rowsAffected: [1] };
    }
  }
  class Transaction {
    async begin() {}
    async commit() { mockEstado.commits += 1; }
    async rollback() { mockEstado.rollbacks += 1; }
  }
  return {
    sql: { Int: 'Int', VarChar: 'VarChar', NVarChar: 'NVarChar', Float: 'Float', Decimal: () => 'Decimal', Request, Transaction },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const app = require('../src/app');
const base = require('../src/services/alimentosBase');

const auth = () => ({ Authorization: `Bearer ${jwt.sign({ id: 1, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' })}` });
const corpo = { objetivo: 'manter_saude', alimentos: [{ food_id: 'IBGE8500903-99', quantity_g: 150 }] };

beforeEach(() => {
  mockFalhaNoItem = null;
  mockEstado.queries.length = 0;
  mockEstado.rollbacks = 0;
  mockEstado.commits = 0;
  base._test.resetar();
});

describe('POST /api/ficha/refeicao com alimento do IBGE/USDA/CIQUAL', () => {
  it('procura o alimento na view com todas as bases (não só na TACO)', async () => {
    await request(app).post('/api/ficha/refeicao').set(auth()).send(corpo);
    const busca = mockEstado.queries.find((c) => c.q.includes('IN (@fid0)'));
    expect(busca.q).toContain('FROM vwAlimentos');
    expect(busca.inputs.fid0).toBe('IBGE8500903-99');
  });

  it('banco já migrado (010): a ficha é criada', async () => {
    const r = await request(app).post('/api/ficha/refeicao').set(auth()).send(corpo);
    expect(r.status).toBe(201);
    expect(mockEstado.commits).toBe(1);
  });

  it('banco com a trava antiga (erro 547): responde 503 explicando a migration 010 e desfaz a transação', async () => {
    mockFalhaNoItem = Object.assign(
      new Error('The INSERT statement conflicted with the FOREIGN KEY constraint "FK_fichaAlimentos_tbltacoNL".'),
      { number: 547 }
    );
    const r = await request(app).post('/api/ficha/refeicao').set(auth()).send(corpo);
    expect(r.status).toBe(503);
    expect(r.body.migracao_pendente).toBe(true);
    expect(r.body.mensagem).toMatch(/npm run migrar/);
    expect(mockEstado.rollbacks).toBe(1);
    expect(mockEstado.commits).toBe(0);
  });

  it('outra violação de chave (547 de outra constraint) continua sendo erro interno', async () => {
    mockFalhaNoItem = Object.assign(new Error('conflicted with the FOREIGN KEY constraint "FK_outra".'), { number: 547 });
    const r = await request(app).post('/api/ficha/refeicao').set(auth()).send(corpo);
    expect(r.status).toBe(500);
  });
});

describe('migration 010', () => {
  const sql = require('fs').readFileSync(require('path').join(__dirname, '..', 'migrations', '010_ficha_alimentos_sem_fk_taco.sql'), 'utf8');

  it('só remove a trava FK_fichaAlimentos_tbltacoNL, de forma idempotente, sem apagar dados', () => {
    expect(sql).toContain('DROP CONSTRAINT FK_fichaAlimentos_tbltacoNL');
    expect(sql).toMatch(/IF EXISTS/);
    expect(sql).not.toMatch(/DELETE\s+FROM|DROP\s+TABLE|TRUNCATE/i);
  });
});

describe('data da ficha (a coluna não tem valor padrão no banco)', () => {
  it('a ficha é gravada com a data de criação', async () => {
    const r = await request(app).post('/api/ficha/refeicao').set(auth()).send(corpo);
    expect(r.status).toBe(201);
    const insert = mockEstado.queries.find((c) => /INSERT INTO fichaAlimentar\s/.test(c.q));
    expect(insert.q).toContain('data_criacao');
    expect(insert.q).toContain('GETDATE()');
  });
});
