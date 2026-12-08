/**
 * A Salus é a mesma nos dois apps: persona/segurança em src/services/salusPersona.js (idêntico ao do WorkoutLite)
 * e, aqui no NutritionLite, ela também conhece os treinos recentes da pessoa (schema treino.*, só leitura).
 */
const fs = require('fs');
const path = require('path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key';

const mockGenerateContent = jest.fn();
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: jest.fn().mockReturnValue({ generateContent: mockGenerateContent }),
  })),
}));

let mockTreino = { sessoes: 6, dias: 5, minutos: 270, kcal: 1800, ultimo: '2026-12-04' };
let mockTabelaAusente = false;
jest.mock('../src/config/db', () => {
  class Request {
    input() { return this; }
    async query(q) {
      if (q.includes('treino.sessoes')) {
        if (mockTabelaAusente) { const e = new Error('Invalid object name'); e.number = 208; throw e; }
        if (q.includes('COUNT(*)')) return { recordset: mockTreino ? [mockTreino] : [{ sessoes: 0 }] };
        return { recordset: [{ tipo: 'forca', atividade: null, duracao_min: 55 }] };
      }
      return { recordset: [], rowsAffected: [0] };
    }
  }
  return { sql: { Int: 'Int', NVarChar: 'NVarChar', VarChar: 'VarChar' }, poolPromise: Promise.resolve({ request: () => new Request() }) };
});

const persona = require('../src/services/salusPersona');
const { contextoDeTreino, conversarComIA, _test } = require('../src/controllers/chatController');

function mockReqRes(body) {
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
  return { req: { usuario: { id: 7 }, body }, res };
}

describe('Persona compartilhada', () => {
  test('o arquivo é idêntico ao do WorkoutLite (quando o outro repositório está ao lado)', () => {
    const outro = path.join(__dirname, '..', '..', 'workoutlite-api', 'src', 'services', 'salusPersona.js');
    if (!fs.existsSync(outro)) return; // CI/clone sem o outro repositório
    const norm = (t) => t.replace(/\r\n/g, '\n');
    expect(norm(fs.readFileSync(outro, 'utf8'))).toBe(norm(fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'salusPersona.js'), 'utf8')));
  });

  test('instruções base falam nos dois apps e mudam só o foco', () => {
    const nl = persona.instrucoesBase('nutritionlite');
    expect(nl).toContain('NutritionLite (alimentação) e do WorkoutLite (treino)');
    expect(nl).toContain('conversando dentro do NutritionLite');
    expect(nl).toContain(persona.DISCLAIMER_EDUCATIVO);
  });

  test('lesão também recebe orientação de segurança (e não vai para a IA)', async () => {
    mockGenerateContent.mockReset();
    _test.clearAllSessionHistories();
    const { req, res } = mockReqRes({ mensagem: 'rompi o ligamento treinando', modo: 'treino' });
    await conversarComIA(req, res);
    expect(res.body.resposta).toBe(persona.RESPOSTA_SEGURA_LESAO);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});

describe('Salus no NutritionLite conhece os treinos do WorkoutLite', () => {
  beforeEach(() => { mockTreino = { sessoes: 6, dias: 5, minutos: 270, kcal: 1800, ultimo: '2026-12-04' }; mockTabelaAusente = false; });

  test('resume os últimos 14 dias de treino', async () => {
    const t = await contextoDeTreino(7);
    expect(t).toContain('Treinos recentes (WorkoutLite');
    expect(t).toContain('6 sessões em 5 dias');
    expect(t).toContain('270 min');
    expect(t).toContain('2026-12-04');
  });

  test('sem treinos ou sem o WorkoutLite no banco, só omite o bloco', async () => {
    mockTreino = null;
    expect(await contextoDeTreino(7)).toBe('');
    mockTabelaAusente = true;
    expect(await contextoDeTreino(7)).toBe('');
  });

  test('o contexto entra no prompt enviado à IA', async () => {
    mockGenerateContent.mockReset();
    mockGenerateContent.mockResolvedValue({ response: { text: () => 'Resposta mock.' } });
    _test.clearAllSessionHistories();
    const { req, res } = mockReqRes({ mensagem: 'O que comer depois do treino de hoje?', modo: 'treino' });
    await conversarComIA(req, res);
    expect(res.statusCode).toBe(200);
    const prompt = mockGenerateContent.mock.calls[0][0];
    expect(prompt).toContain('Treinos recentes (WorkoutLite');
    expect(prompt).toContain('Você é a Salus');
    expect(prompt).toMatch(/Modo treino/);
  });
});
