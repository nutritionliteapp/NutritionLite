/*
 * Movimento "Apple" (movimento.css e movimento.js): precisa estar em todas as páginas, respeitar
 * prefers-reduced-motion e não mexer no que o CSS das páginas já faz (usa `scale`, não `transform`).
 */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const VIEWS = fs.readdirSync(path.join(raiz, 'src/Views')).filter((f) => f.endsWith('.html'));

describe('Movimento: carregado em todas as páginas', () => {
  test.each(VIEWS)('%s liga movimento.css antes do tema.css e movimento.js', (arq) => {
    const html = ler(`src/Views/${arq}`);
    const css = html.indexOf('/css/movimento.css');
    const tema = html.indexOf('/css/tema.css');
    expect(css).toBeGreaterThan(-1);
    expect(tema).toBeGreaterThan(css);
    expect(html).toContain('/scripts/movimento.js');
  });
});

describe('Movimento: pressão do botão (movimento.js)', () => {
  const js = ler('public/scripts/movimento.js');

  test('respeita reduzir movimento e usa a propriedade scale (não transform)', () => {
    expect(js).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(js).toMatch(/scale:\s*'1'/);
    expect(js).not.toMatch(/transform:\s*['"]/);
  });

  test('usa mola (linear()) com curva de reserva e não anima o que já tem resposta própria', () => {
    expect(js).toContain("CSS.supports('animation-timing-function', 'linear(0, 1)')");
    expect(js).toContain('cubic-bezier(0.34, 1.56, 0.64, 1)');
    expect(js).toContain('.chip, .nl-mais-btn, .menu a, .nl-menu a');
  });

  test('não usa innerHTML nem eval', () => {
    expect(js).not.toMatch(/innerHTML|eval\(/);
  });
});

describe('Movimento: janelas, folhas e saídas (movimento.css)', () => {
  const css = ler('public/css/movimento.css');

  test('modais do diário e da foto saem animados (transição de display e @starting-style)', () => {
    expect(css).toContain('allow-discrete');
    expect(css).toContain('@starting-style');
    expect(css).toMatch(/\.modal\[hidden\],\s*\n?\.foto-modal\[hidden\]/);
  });

  test('reduzir movimento desliga a troca de página e o encolher das janelas', () => {
    const bloco = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(bloco).toContain('@view-transition { navigation: none; }');
    expect(bloco).toContain('translate(-50%, -50%)');
  });

  test('sem transition: all e sem animação infinita', () => {
    expect(css).not.toMatch(/transition:\s*all\b/);
    expect(css).not.toMatch(/animation[^;]*infinite/);
  });
});

describe('Movimento: saída do tutorial da Salus e menu do celular', () => {
  test('o tutorial e a dica saem por NLMovimento.remover (com reserva sem ele)', () => {
    const g = ler('public/scripts/salus-guia.js');
    expect(g).toContain('sairAnimado(fundo)');
    expect(g).toContain('sairAnimado(raiz)');
    expect(g).toContain('window.NLMovimento.remover');
  });

  test('o menu do celular da landing abre e fecha por visibilidade e escala (não por display)', () => {
    const c = ler('public/css/landing.css');
    expect(c).toMatch(/\.topo nav ul \{[^}]*visibility: hidden;[^}]*opacity: 0;[^}]*transform: scale\(0\.94\)/);
    expect(c).toMatch(/\.topo nav ul\.active \{[^}]*visibility: visible;[^}]*opacity: 1/);
  });
});
