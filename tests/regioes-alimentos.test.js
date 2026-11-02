/** Regiões de alimentos, medidas caseiras e busca por região (com e sem a migration 009). */
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock('../src/middlewares/rateLimiter', () => ({
  ...jest.requireActual('../src/middlewares/rateLimiter'),
  limiteGeral: (req, res, next) => next(),
  limiteLogin: (req, res, next) => next(),
}));

let mockTemView = true;
let mockMedidasErro = null;
let mockLinhas = null;
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  class Request {
    constructor() { this.inputs = {}; }
    input(k, _t, v) { this.inputs[k] = v; return this; }
    async query(q) {
      mockConsultas.push({ q, inputs: { ...this.inputs } });
      if (q.includes('OBJECT_ID')) return { recordset: [{ vw_alimentos_id: mockTemView ? 99 : null }] };
      if (q.includes('GROUP BY regiao')) return { recordset: [{ regiao: 'BR ', n: 2350 }, { regiao: 'US', n: 7793 }, { regiao: 'EU', n: 3182 }] };
      if (q.includes('COUNT(*) AS n FROM tbltacoNL')) return { recordset: [{ n: 597 }] };
      if (q.includes('FROM dbo.medidasCaseiras')) {
        if (mockMedidasErro) throw mockMedidasErro;
        return { recordset: [{ descricao: 'Colher de sopa', gramas: '25.00' }, { descricao: 'Concha', gramas: '117.00' }] };
      }
      if (q.includes('SELECT TOP')) {
        if (mockLinhas) return { recordset: mockLinhas };
        return { recordset: [{ id_alimento: 'US171477', nome_alimento: 'Chicken, breast, roasted', energia_kcal: '165', proteina: '31', carboidratos: '0', lipideos: '3,6', fonte: 'USDA' }] };
      }
      return { recordset: [] };
    }
  }
  return { sql: { VarChar: 'VarChar', NVarChar: 'NVarChar', Int: 'Int' }, poolPromise: Promise.resolve({ request: () => new Request() }) };
});

const app = require('../src/app');
const base = require('../src/services/alimentosBase');
const controlador = require('../src/controllers/alimentosController');

const token = () => jwt.sign({ id: 1, email: 'a@a.com' }, process.env.JWT_SECRET, { expiresIn: '1h' });

beforeEach(() => {
  mockConsultas.length = 0;
  mockTemView = true;
  mockMedidasErro = null;
  mockLinhas = null;
  base._test.resetar();
  controlador._resetarRegioes();
});

describe('GET /api/alimentos/regioes', () => {
  it('com as bases importadas: Brasil, EUA e Europa, com a quantidade de alimentos de cada uma', async () => {
    const r = await request(app).get('/api/alimentos/regioes');
    expect(r.status).toBe(200);
    expect(r.body.padrao).toBe('BR');
    expect(r.body.regioes.map((x) => x.codigo)).toEqual(['BR', 'US', 'EU']);
    expect(r.body.regioes.find((x) => x.codigo === 'US')).toMatchObject({ fonte: 'USDA', alimentos: 7793 });
  });

  it('sem a migration 009: só o Brasil (nenhuma região fantasma)', async () => {
    mockTemView = false;
    const r = await request(app).get('/api/alimentos/regioes');
    expect(r.body.regioes.map((x) => x.codigo)).toEqual(['BR']);
    expect(r.body.regioes[0].alimentos).toBe(597);
  });
});

describe('GET /api/alimentos/medidas/:id', () => {
  it('devolve as medidas caseiras com gramas numéricas', async () => {
    const r = await request(app).get('/api/alimentos/medidas/IBGE6300101-99');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ descricao: 'Colher de sopa', gramas: 25 }, { descricao: 'Concha', gramas: 117 }]);
    expect(mockConsultas.find((c) => c.q.includes('medidasCaseiras')).inputs.id).toBe('IBGE6300101-99');
  });

  it('id com caracteres estranhos é recusado antes de ir ao banco', async () => {
    const r = await request(app).get('/api/alimentos/medidas/' + encodeURIComponent("1'; DROP TABLE x;--"));
    expect(r.status).toBe(400);
    expect(mockConsultas.some((c) => c.q.includes('medidasCaseiras'))).toBe(false);
  });

  it('tabela ainda não criada (erro 208) → lista vazia, não erro', async () => {
    mockMedidasErro = Object.assign(new Error("Invalid object name 'dbo.medidasCaseiras'."), { number: 208 });
    const r = await request(app).get('/api/alimentos/medidas/1');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });
});

describe('busca por região', () => {
  it('/consulta?regiao=US consulta a view filtrando pelos EUA', async () => {
    const r = await request(app).get('/api/alimentos/consulta?busca=chicken%20breast&regiao=US');
    expect(r.status).toBe(200);
    const sel = mockConsultas.find((c) => c.q.includes('SELECT TOP'));
    expect(sel.q).toContain('FROM vwAlimentos');
    expect(sel.inputs.regiao).toBe('US');
    expect(sel.inputs.b0).toBe('%chicken%');
    expect(sel.inputs.b1).toBe('%breast%');
  });

  it('sem região no pedido, vale o Brasil', async () => {
    await request(app).get('/api/alimentos/consulta?busca=arroz');
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).inputs.regiao).toBe('BR');
  });

  it('o Diário devolve a fonte do alimento e o nome legível, e respeita a região', async () => {
    const r = await request(app).get('/api/diario/alimentos?q=chicken&regiao=US').set('Authorization', `Bearer ${token()}`);
    expect(r.status).toBe(200);
    expect(r.body[0]).toMatchObject({ id: 'US171477', nome: 'Chicken, breast, roasted', fonte: 'USDA', kcal_100g: 165, proteina_100g: 31, gordura_100g: 3.6 });
    expect(mockConsultas.find((c) => c.q.includes('SELECT TOP')).inputs.regiao).toBe('US');
  });

  it('só a TACO troca hífen por espaço no nome; IBGE (Couve-flor) e USDA (oven-roasted) ficam como vieram', async () => {
    mockLinhas = [
      { id_alimento: '4', nome_alimento: 'Carne-bovina-musculo-sem-gordura-cozido', energia_kcal: '194', fonte: 'TACO' },
      { id_alimento: 'IBGE6400101-99', nome_alimento: 'Couve-flor, cozido', energia_kcal: '25', fonte: 'IBGE' },
      { id_alimento: 'US1', nome_alimento: 'Chicken breast, oven-roasted', energia_kcal: '131', fonte: 'USDA' },
    ];
    const r = await request(app).get('/api/diario/alimentos?q=teste').set('Authorization', `Bearer ${token()}`);
    expect(r.body.map((x) => x.nome)).toEqual(['Carne bovina musculo sem gordura cozido', 'Couve-flor, cozido', 'Chicken breast, oven-roasted']);
  });

  it('sem a coluna fonte (consulta antiga) o alimento é tratado como TACO', async () => {
    mockLinhas = [{ id_alimento: '1', nome_alimento: 'Arroz-integral-cozido', energia_kcal: '124' }];
    const r = await request(app).get('/api/diario/alimentos?q=arroz').set('Authorization', `Bearer ${token()}`);
    expect(r.body[0]).toMatchObject({ nome: 'Arroz integral cozido', fonte: 'TACO' });
  });
});
