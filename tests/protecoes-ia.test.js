/** Proteções da auditoria de 12/12: tetos de IA, emergência sem cota e respostas prontas com restrição. */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini-key';

const { EventEmitter } = require('events');

const mockGerar = jest.fn(async () => ({ response: { text: () => 'Resposta da IA' } }));
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: () => ({ generateContent: mockGerar }),
  })),
}));

let mockPreferencias = [];
jest.mock('../src/config/db', () => {
  class Request {
    input() { return this; }
    async query(q) {
      if (q.includes('perfilNutricional')) return { recordset: mockPreferencias, rowsAffected: [1] };
      return { recordset: [], rowsAffected: [1] };
    }
  }
  return {
    sql: { Int: 'Int', NVarChar: 'NVarChar', VarChar: 'VarChar' },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const { limiteIAUsuario, _test } = require('../src/middlewares/limiteIA');
const { conversarComIA } = require('../src/controllers/chatController');

function resposta() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.locals = {};
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; res.emit('finish'); return res; };
  return res;
}

function passar(recurso, req) {
  const res = resposta();
  let passou = false;
  limiteIAUsuario(recurso)(req, res, () => { passou = true; });
  return { passou, res };
}

beforeEach(() => {
  _test.contadores.clear();
  _test.geral.usado = 0;
  delete process.env.LIMITE_IA_CHAT;
  delete process.env.LIMITE_IA_GLOBAL;
  mockPreferencias = [];
  mockGerar.mockClear();
});

describe('tetos diários de IA', () => {
  test('o chat de quem tem conta para no limite', () => {
    process.env.LIMITE_IA_CHAT = '2';
    const req = { usuario: { id: 1 } };
    expect(passar('chat', req).passou).toBe(true);
    expect(passar('chat', req).passou).toBe(true);
    const terceira = passar('chat', req);
    expect(terceira.passou).toBe(false);
    expect(terceira.res.statusCode).toBe(429);
    expect(terceira.res.body.mensagem).toMatch(/2 mensagens de hoje/);
  });

  test('o teto geral vale para todos, inclusive visitante', () => {
    process.env.LIMITE_IA_GLOBAL = '1';
    expect(passar('chat', {}).passou).toBe(true);
    const outra = passar('rotulos', { usuario: { id: 2 } });
    expect(outra.passou).toBe(false);
    expect(outra.res.body.limite_geral).toBe(true);
  });

  test('mensagem de emergência passa mesmo com a cota esgotada', () => {
    process.env.LIMITE_IA_GLOBAL = '1';
    passar('chat', {});
    expect(passar('chat', { usuario: { id: 1 }, semCota: true }).passou).toBe(true);
  });

  test('resposta que não chamou a IA não consome cota', () => {
    const req = { usuario: { id: 1 } };
    const res = resposta();
    limiteIAUsuario('chat')(req, res, () => { res.locals.semCustoIA = true; res.json({}); });
    expect(_test.geral.usado).toBe(0);
    expect(_test.contadores.get('chat:1').usado).toBe(0);
  });
});

describe('respostas prontas', () => {
  const perguntar = async (mensagem) => {
    const res = resposta();
    await conversarComIA({ usuario: { id: 7 }, body: { mensagem } }, res);
    return res.body.resposta;
  };

  test('só valem quando a mensagem é a própria pergunta', async () => {
    expect(await perguntar('como aumentar proteína?')).toMatch(/Inclua ovos/);
    expect(mockGerar).not.toHaveBeenCalled();
    expect(await perguntar('sou vegano, como aumentar proteína?')).toMatch(/Resposta da IA/);
  });

  test('quem informou restrição no perfil é respondido pela IA, com a restrição no pedido', async () => {
    mockPreferencias = [{ restricoes: 'vegano', alergias: 'amendoim' }];
    expect(await perguntar('como aumentar proteína?')).toMatch(/Resposta da IA/);
    const pedido = mockGerar.mock.calls[0][0];
    expect(pedido).toMatch(/amendoim/);
    expect(pedido).toMatch(/Nunca sugira alimento/);
    expect(pedido).toMatch(/Fale apenas de alimentação/);
  });
});
