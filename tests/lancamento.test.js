/**
 * Acesso antecipado: faixa com contagem regressiva na página inicial e aviso no cadastro.
 * Some sozinha na data do lançamento, ou antes, com LANCAMENTO_EM=desligado.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/config/db', () => ({ sql: {}, poolPromise: Promise.resolve({}) }));

const { lancamento, aplicarLancamento } = require('../src/config/lancamento');
const app = require('../src/app');

const FUTURO = '2099-02-09T09:00:00-03:00';
const original = process.env.LANCAMENTO_EM;
afterEach(() => {
  if (original === undefined) delete process.env.LANCAMENTO_EM;
  else process.env.LANCAMENTO_EM = original;
});

describe('Data do lançamento', () => {
  const antes = new Date('2026-12-14T12:00:00-03:00');

  test('o padrão é a terça de Carnaval de 2027, 9h de Brasília', () => {
    delete process.env.LANCAMENTO_EM;
    expect(lancamento(antes)).toEqual({ iso: '2027-02-09T12:00:00.000Z', texto: '9 de fevereiro de 2027' });
  });

  test('a variável LANCAMENTO_EM troca a data', () => {
    process.env.LANCAMENTO_EM = '2027-03-01T09:00:00-03:00';
    expect(lancamento(antes).texto).toBe('1 de março de 2027');
  });

  test('desligado ou data já passada: sem acesso antecipado', () => {
    process.env.LANCAMENTO_EM = 'desligado';
    expect(lancamento(antes)).toBeNull();
    delete process.env.LANCAMENTO_EM;
    expect(lancamento(new Date('2027-02-09T09:00:01-03:00'))).toBeNull();
  });

  test('data escrita errada não derruba o site: vale o padrão', () => {
    process.env.LANCAMENTO_EM = 'carnaval';
    expect(lancamento(antes).texto).toBe('9 de fevereiro de 2027');
  });

  test('aplicarLancamento preenche o trecho marcado ou o remove inteiro', () => {
    const html = 'a<!--lancamento-->[__LANCAMENTO_ISO__|__LANCAMENTO_DATA__]<!--/lancamento-->b';
    expect(aplicarLancamento(html, { iso: 'X', texto: 'Y' })).toBe('a[X|Y]b');
    expect(aplicarLancamento(html, null)).toBe('ab');
  });
});

describe('Páginas', () => {
  test.each(['/', '/login'])('%s mostra o acesso antecipado com a data, sem marcador sobrando', async (rota) => {
    process.env.LANCAMENTO_EM = FUTURO;
    const r = await request(app).get(rota);
    expect(r.status).toBe(200);
    expect(r.text).toContain('Acesso antecipado');
    expect(r.text).toContain('9 de fevereiro de 2099');
    expect(r.text).not.toMatch(/__LANCAMENTO|<!--\/?lancamento/);
  });

  test.each(['/', '/login'])('%s sem nenhum vestígio quando desligado', async (rota) => {
    process.env.LANCAMENTO_EM = 'desligado';
    const r = await request(app).get(rota);
    expect(r.status).toBe(200);
    expect(r.text).not.toMatch(/antecipado|lancamento/i);
  });
});

describe('Contagem no navegador', () => {
  const carregar = () => {
    const janela = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/scripts/lancamento.js'), 'utf8'), {
      window: janela,
      document: { getElementById: () => null },
    });
    return janela.NLLancamento;
  };

  test('separa dias, horas, minutos e segundos', () => {
    const ms = ((57 * 24 + 3) * 60 + 4) * 60000 + 5000;
    expect({ ...carregar().partes(ms) }).toEqual({ dias: 57, horas: 3, minutos: 4, segundos: 5 });
  });

  test('na hora do lançamento (ou depois) não há o que contar', () => {
    expect(carregar().partes(0)).toBeNull();
    expect(carregar().partes(-1)).toBeNull();
  });
});
