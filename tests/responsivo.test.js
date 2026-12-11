/*
 * Responsividade em telas pequenas e grandes (checagem de 09/12/2026, 7 larguras de 320 a 2560 px):
 *  - o conteúdo do app fica centralizado em telas largas (antes o diário, o cardápio e os rótulos ficavam colados
 *    à esquerda com um vazio enorme à direita);
 *  - o login e a landing crescem junto com a tela (base em rem);
 *  - alvo de toque de 44 px no botão do dia (antes tinha 21 px).
 */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');

describe('Responsivo: telas largas', () => {
  const app = ler('public/css/app.css');

  test('o conteúdo do app é centralizado por preenchimento lateral (a barra de rolagem fica na borda da janela)', () => {
    const bloco = app.slice(app.indexOf('@media (min-width: 1500px)'));
    expect(bloco).toMatch(/\.main-content \{[^}]*max-width: none;[^}]*padding-inline: max\(40px, calc\(\(100% - var\(--nl-conteudo, 1500px\)\) \/ 2\)\)/);
    expect(bloco).toContain('.main-content:has(.resumo-grade) { --nl-conteudo: 1100px; }');
    expect(bloco).toContain('.main-content:has(.cardapio-form) { --nl-conteudo: 920px; }');
    expect(bloco).toContain('.main-content:has(.upload-zone) { --nl-conteudo: 968px; }');
  });

  test.each(['public/css/login.css', 'public/css/landing.css'])('%s cresce a base em monitores largos', (arq) => {
    const css = ler(arq);
    expect(css).toMatch(/@media \(min-width: 1700px\)[\s\S]*?font-size: 112\.5%/);
    expect(css).toMatch(/@media \(min-width: 2200px\)[\s\S]*?font-size: 125%/);
  });

  test('o formulário do login é medido em rem (acompanha a escala), não em px', () => {
    const css = ler('public/css/login.css');
    expect(css).toContain('.container { width: 100%; max-width: 27.5rem; }');
    expect(css).not.toMatch(/max-width:\s*440px/);
  });
});

describe('Responsivo: toque', () => {
  test('o botão do dia no diário tem pelo menos 44 px de altura', () => {
    expect(ler('public/css/app.css')).toMatch(/\.dia-rotulo \{[^}]*min-height: 44px/);
  });
});
