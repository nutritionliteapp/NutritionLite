/**
 * Salus, o mascote que ensina o site (public/scripts/salus-guia.js): o conteúdo do tutorial e das dicas
 * precisa existir de verdade (páginas que carregam o script, telas que o texto cita, imagens do mascote).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');
const lerArquivo = (...partes) => fs.readFileSync(path.join(RAIZ, ...partes), 'utf8');

/* Roda o script num "navegador" mínimo (sem DOM) só para ler o conteúdo exposto em NLSalus._conteudo. */
function carregarConteudo() {
  const ctx = {
    document: { readyState: 'loading', addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    location: { pathname: '/', search: '' },
    setTimeout,
    console,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(lerArquivo('public', 'scripts', 'salus-guia.js'), ctx);
  return ctx.NLSalus._conteudo;
}

/* Página (rota) → arquivo da tela. */
const TELAS = {
  '/': 'landing.html',
  '/home': 'home.html',
  '/diario': 'diario.html',
  '/rotulos': 'rotulos.html',
  '/cardapio': 'cardapio.html',
  '/taco': 'taco.html',
  '/chat': 'chat.html',
  '/dashboard': 'dashboard.html',
  '/ficha': 'ficha.html',
  '/minhas-fichas': 'minhas-fichas.html',
  '/perfil': 'perfil.html',
  '/noticias': 'noticias.html',
};

describe('Salus: arquivos do mascote', () => {
  test.each(['salus.webp', 'salus-base.webp', 'salus-avatar.webp'])('imagem %s existe e não está vazia', (arquivo) => {
    const p = path.join(RAIZ, 'public', 'imgs', 'salus', arquivo);
    expect(fs.existsSync(p)).toBe(true);
    expect(fs.statSync(p).size).toBeGreaterThan(5000);
  });

  test('o CSS referenciado existe', () => {
    expect(fs.existsSync(path.join(RAIZ, 'public', 'css', 'salus-guia.css'))).toBe(true);
    expect(lerArquivo('public', 'scripts', 'salus-guia.js')).toContain('/css/salus-guia.css');
  });
});

describe('Salus: páginas que carregam o guia', () => {
  test.each(Object.entries(TELAS))('%s (%s) inclui salus-guia.js', (_rota, arquivo) => {
    expect(lerArquivo('src', 'Views', arquivo)).toContain('/scripts/salus-guia.js');
  });

  test('a página inicial tem o botão "Ver como funciona"', () => {
    expect(lerArquivo('src', 'Views', 'landing.html')).toContain('data-salus-tour');
  });

  test('o Perfil (configurações) tem o cartão para rever o tutorial', () => {
    const html = lerArquivo('src', 'Views', 'perfil.html');
    expect(html).toContain('id="salus-card"');
    expect(html).toContain('data-salus-tour');
    expect(html).toContain('id="salusDicas"');
    expect(html).toContain('/css/salus-guia.css');
  });

  test('o tutorial abre sozinho só uma vez por conta e avisa onde rever', () => {
    const js = lerArquivo('public', 'scripts', 'salus-guia.js');
    expect(js).toContain("chave(BASE_TOUR)"); // marcação por conta (id do usuário no token)
    expect(js).toContain('abrirTour({ primeira: true })');
    expect(js).toContain('Tutorial do Salus'); // texto do aviso final aponta para o cartão do Perfil
    expect(js).toContain('/perfil#tutorial');
    // visitante não recebe o tutorial sozinho (só pelo botão)
    expect(js).toMatch(/if \(!logado\(\)\) return;/);
  });

  test('o login abre o cadastro quando vem de /login#cadastro', () => {
    expect(lerArquivo('public', 'scripts', 'login.js')).toContain("'#cadastro'");
  });
});

describe('Salus: tutorial de início', () => {
  const { passosTour } = carregarConteudo();

  test.each([
    ['visitante', false],
    ['logado', true],
  ])('tem pelo menos 5 passos completos (%s)', (_nome, logado) => {
    const passos = passosTour(logado);
    expect(passos.length).toBeGreaterThanOrEqual(5);
    for (const p of passos) {
      expect(p.titulo).toBeTruthy();
      expect(p.texto.length).toBeGreaterThan(40);
      expect(p.icone).toMatch(/^bx/);
    }
  });

  test('o último passo leva ao cadastro (visitante) ou ao perfil (logado)', () => {
    expect(passosTour(false).pop().final).toBe('visitante');
    expect(passosTour(true).pop().final).toBe('logado');
  });

  test('só usa expressões e acessórios que existem', () => {
    const { HUMORES, ACESSORIOS } = carregarConteudo();
    for (const p of [...passosTour(false), ...passosTour(true)]) {
      expect(HUMORES[p.humor]).toBeDefined();
      if (p.acess) expect(ACESSORIOS[p.acess]).toBeDefined();
    }
  });

  test('menciona as ferramentas principais do site', () => {
    const texto = passosTour(false).map((p) => `${p.titulo} ${p.texto}`).join(' ').toLowerCase();
    for (const termo of ['diário', 'rótulo', 'cardápio', 'tabela', 'chat', 'dashboard', 'perfil']) {
      expect(texto).toContain(termo);
    }
  });
});

describe('Salus: dicas por área', () => {
  const { DICAS, HUMORES, ACESSORIOS } = carregarConteudo();
  const app = lerArquivo('src', 'app.js');

  test('cobre todas as áreas do sistema', () => {
    expect(Object.keys(DICAS).sort()).toEqual(['/home', '/diario', '/rotulos', '/cardapio', '/taco', '/chat', '/dashboard', '/ficha', '/minhas-fichas', '/perfil', '/noticias'].sort());
  });

  test.each(Object.keys(DICAS))('%s: a rota existe e as dicas apontam para campos reais da tela', (rota) => {
    expect(app).toContain(`'${rota}'`);
    const html = lerArquivo('src', 'Views', TELAS[rota]);
    for (const dica of DICAS[rota]) {
      expect(dica.t).toBeTruthy();
      expect(dica.x.length).toBeGreaterThan(30);
      expect(HUMORES[dica.humor || 'feliz']).toBeDefined();
      if (dica.acess) expect(ACESSORIOS[dica.acess]).toBeDefined();
      const achou = dica.alvo.some((seletor) => {
        const nome = seletor.slice(1);
        if (seletor.startsWith('#')) return html.includes(`id="${nome}"`);
        if (seletor === '.nl-sidebar') return true; // menu injetado por sidebar.js
        return new RegExp(`class="[^"]*\\b${nome}\\b[^"]*"`).test(html);
      });
      expect({ rota, dica: dica.t, achou }).toEqual({ rota, dica: dica.t, achou: true });
    }
  });
});
