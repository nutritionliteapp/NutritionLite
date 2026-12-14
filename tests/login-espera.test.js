const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/config/db', () => ({
  sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime' },
  poolPromise: Promise.resolve({
    request: () => ({
      input() {
        return this;
      },
      query: async () => ({ recordset: [], rowsAffected: [0] }),
    }),
  }),
}));

const app = require('../src/app');

const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

/** Executa public/scripts/login-espera.js como o navegador faria, com o relógio falso do Jest. */
function carregarEspera() {
  const janela = {};
  vm.runInNewContext(ler('public', 'scripts', 'login-espera.js'), {
    window: janela,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  return janela.NLEspera;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('Aviso quando o servidor demora a responder', () => {
  const novaMensagem = () => ({ textContent: '', className: 'mensagem' });

  test('resposta rápida: nenhum aviso aparece', () => {
    const el = novaMensagem();
    const cancelar = carregarEspera().avisarDemora(el);
    jest.advanceTimersByTime(2000);
    cancelar();
    jest.advanceTimersByTime(60000);
    expect(el.textContent).toBe('');
  });

  test('depois de 6 s sem resposta, explica que o servidor está acordando', () => {
    const el = novaMensagem();
    carregarEspera().avisarDemora(el);
    jest.advanceTimersByTime(5999);
    expect(el.textContent).toBe('');
    jest.advanceTimersByTime(1);
    expect(el.textContent).toMatch(/servidor está acordando/i);
    expect(el.textContent).toMatch(/um minuto/i);
    expect(el.className).toBe('mensagem');
  });
});

describe('Contagem do botão de reenviar', () => {
  const novoBotao = () => ({ disabled: false, textContent: 'Reenviar e-mail de confirmação' });

  test('o botão começa travado, conta os segundos e volta ao rótulo original', () => {
    const botao = novoBotao();
    carregarEspera().contarReenvio(botao, 60);
    expect(botao.disabled).toBe(true);
    expect(botao.textContent).toBe('Reenviar em 60s');
    jest.advanceTimersByTime(1000);
    expect(botao.textContent).toBe('Reenviar em 59s');
    jest.advanceTimersByTime(59000);
    expect(botao.disabled).toBe(false);
    expect(botao.textContent).toBe('Reenviar e-mail de confirmação');
  });
});

describe('Acordar o banco enquanto a pessoa ainda digita', () => {
  const novoFormulario = () => {
    const ouvintes = {};
    return {
      addEventListener: (tipo, fn) => {
        ouvintes[tipo] = fn;
      },
      tocar: () => ouvintes.focusin && ouvintes.focusin(),
    };
  };

  test('só no primeiro toque em um formulário, uma vez para a página toda', () => {
    const buscar = jest.fn(() => Promise.resolve());
    const espera = carregarEspera();
    const entrar = novoFormulario();
    const criar = novoFormulario();
    espera.acordarAoFocar(entrar, buscar);
    espera.acordarAoFocar(criar, buscar);
    expect(buscar).not.toHaveBeenCalled();
    entrar.tocar();
    entrar.tocar();
    criar.tocar();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar).toHaveBeenCalledWith('/api/teste/conexao');
  });

  test('se a chamada falhar, nada quebra', async () => {
    const buscar = jest.fn(() => Promise.reject(new Error('sem rede')));
    const form = novoFormulario();
    carregarEspera().acordarAoFocar(form, buscar);
    expect(() => form.tocar()).not.toThrow();
    await Promise.resolve();
  });
});

describe('Telas de entrar e criar conta', () => {
  const login = () => ler('src', 'Views', 'login.html');

  test('os dois formulários ligam o aquecimento do banco', () => {
    expect(login().match(/NLEspera\.acordarAoFocar\(/g)).toHaveLength(2);
  });

  test('logo depois do cadastro o reenvio já nasce em contagem (o servidor ignora pedidos antes de 1 min)', () => {
    expect(login()).toMatch(/oferecerReenvio\(msgCadastro, data\.email, 60\)/);
  });

  test('os dois formulários avisam da demora e cancelam o aviso quando a resposta chega', () => {
    expect(login()).toContain('/scripts/login-espera.js');
    expect(login().match(/NLEspera\.avisarDemora\(/g)).toHaveLength(2);
    expect(login().match(/pararAviso\(\)/g).length).toBeGreaterThanOrEqual(2);
  });

  test('quem não recebe o e-mail tem para onde ir, com o endereço de suporte preenchido', async () => {
    const res = await request(app).get('/login');
    expect(res.text).toMatch(/id="ajudaCadastro"/);
    expect(res.text).not.toContain('__SUPORTE_EMAIL__');
  });

  test('entrar por e-mail não faz a pessoa esperar mais que o login social', () => {
    expect(login()).not.toContain('3500');
  });

  test('link de confirmação já usado: diz que dá para entrar se a conta já foi confirmada', async () => {
    jest.useRealTimers();
    const res = await request(app).get('/api/usuarios/confirmar-email/token-qualquer');
    expect(res.status).toBe(400);
    expect(res.text).toMatch(/já confirmou/i);
  });
});
