/**
 * O que os buscadores e as prévias de link enxergam: llms.txt, canonical, Open Graph e
 * dados estruturados das páginas abertas. Banco simulado.
 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.PUBLIC_URL = 'https://exemplo.test';

jest.mock('../src/config/db', () => ({
  sql: new Proxy({}, { get: () => () => 'tipo' }),
  poolPromise: Promise.resolve({ request: () => ({ input() { return this; }, query: async () => ({ recordset: [] }) }) }),
}));

const app = require('../src/app');
const taco = require('../src/services/tacoPublica');
const { dicaDoDia } = require('../src/services/metasDiarias');

const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const meta = (html, atributo, nome) => (html.match(new RegExp(`<meta ${atributo}="${nome}" content="([^"]*)"`)) || [])[1];
const canonico = (html) => (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];

describe('llms.txt', () => {
  test('resume o site e aponta para as páginas abertas com endereço completo', async () => {
    const res = await request(app).get('/llms.txt');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text.startsWith('# NutritionLite\n')).toBe(true);
    for (const rota of ['/', '/alimentos', '/calculadora', '/taco', '/noticias', '/privacidade', '/termos']) {
      expect(res.text).toContain(`](https://exemplo.test${rota})`);
    }
    expect(res.text).toContain('não substitui');
    expect(res.text).not.toMatch(/\/api\/|__BASE_URL__|\/diario|\/perfil/);
  });
});

describe('prévia de link e endereço oficial', () => {
  test.each(['/taco', '/noticias'])('%s tem canonical, Open Graph e cartão', async (rota) => {
    const res = await request(app).get(rota);

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('__BASE_URL__');
    expect(canonico(res.text)).toBe(`https://exemplo.test${rota}`);
    expect(meta(res.text, 'property', 'og:url')).toBe(`https://exemplo.test${rota}`);
    expect(meta(res.text, 'property', 'og:title')).toBeTruthy();
    expect(meta(res.text, 'property', 'og:image')).toBe('https://exemplo.test/imgs/og-image.png');
    expect(meta(res.text, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  test('/login tem canonical', async () => {
    const res = await request(app).get('/login');
    expect(canonico(res.text)).toBe('https://exemplo.test/login');
  });

  test.each(['/alimentos', '/calculadora', `/alimento/${taco.carregar().lista[0].slug}`])('%s leva a imagem na prévia', async (rota) => {
    const res = await request(app).get(rota);

    expect(res.status).toBe(200);
    expect(meta(res.text, 'property', 'og:image')).toBe('https://exemplo.test/imgs/og-image.png');
    expect(meta(res.text, 'property', 'og:site_name')).toBe('NutritionLite');
    expect(meta(res.text, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  test('a página de um alimento descreve a trilha em dados estruturados', async () => {
    const alimento = taco.carregar().lista[0];
    const res = await request(app).get(`/alimento/${alimento.slug}`);
    const bloco = res.text.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    const dados = JSON.parse(bloco);

    expect(dados['@type']).toBe('BreadcrumbList');
    expect(dados.itemListElement.map((i) => i.item)).toEqual([
      'https://exemplo.test/alimentos',
      `https://exemplo.test/alimento/${alimento.slug}`,
    ]);
    expect(dados.itemListElement[1].name).toBe(alimento.nome);
  });

  test('a página de notícias tem um título principal', () => {
    expect(ler('src', 'Views', 'noticias.html')).toMatch(/<h1 [^>]*id="noticias-data"[^>]*>[^<]*Notícias/);
  });
});

describe('Diário', () => {
  test('a dica da Salus escreve milhar do mesmo jeito que o resto da tela', () => {
    const progresso = { kcal: { pct: 62, falta: 1175 }, proteina: { pct: 80, falta: 20 }, fibra: { pct: 90, falta: 2 } };
    expect(dicaDoDia(progresso, 10, 2).texto).toContain('Faltam 1.175 kcal');
  });

  test('a busca tem nome para leitor de tela e o gráfico explica a linha da meta', () => {
    const html = ler('src', 'Views', 'diario.html');
    expect(html).toMatch(/<input[^>]*id="buscaInput"[^>]*aria-label="Buscar alimento"/);
    expect(html).toContain('id="semanaLegenda"');
    expect(ler('public', 'scripts', 'diario.js')).toContain('semanaLegenda');
  });
});
