/*
 * As classes da landing não podem colidir com as de outras páginas: o tema.css (e o CSS do menu e da Salus) é
 * carregado junto, e uma regra de outra tela pinta a landing sem ninguém perceber. Foi assim que ".passo"
 * (dos cartões da página de rótulos) ganhou um fundo no tema escuro. Por isso os passos se chamam "cena-passo".
 */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'src/Views/landing.html'), 'utf8');

const usadas = new Set();
for (const m of html.matchAll(/class="([^"]+)"/g)) m[1].split(/\s+/).forEach((c) => c && usadas.add(c));

// logo: o tema escuro põe um fundo claro no logotipo de propósito; btn: em salus-guia.css só vale dentro de .salus-config-acoes
const PERMITIDAS = new Set(['logo', 'btn']);

describe('Landing: classes sem colisão com o CSS carregado junto', () => {
  test.each(['tema.css', 'movimento.css', 'sidebar.css', 'salus-guia.css', 'tokens.css'])('%s', (arq) => {
    const css = fs.readFileSync(path.join(raiz, 'public/css', arq), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const seletores = new Set([...css.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]));
    const colisoes = [...usadas].filter((c) => seletores.has(c) && !PERMITIDAS.has(c));
    expect({ arq, colisoes }).toEqual({ arq, colisoes: [] });
  });

  test('os passos da cena usam o prefixo cena-', () => {
    expect(html).toContain('class="cena-passos"');
    expect(html).not.toMatch(/class="passo[ "]|class="passos"|class="passo-num"/);
  });
});
