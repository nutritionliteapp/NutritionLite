/**
 * Revisão de design/conteúdo (dez/2026): o site não pode voltar a ter cara de "gerado por IA" nem afirmar o que não é verdade.
 * Cobre botões, emojis, travessões, animações, favicon, domínio centralizado, páginas legais e o conteúdo da landing.
 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');

process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/config/db', () => ({
  sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime' },
  poolPromise: Promise.resolve({ request: () => ({ input() { return this; }, query: async () => ({ recordset: [] }) }) }),
}));

const app = require('../src/app');

const RAIZ = path.join(__dirname, '..');
const ler = (...p) => fs.readFileSync(path.join(RAIZ, ...p), 'utf8');
const listar = (dir, ext) => fs.readdirSync(path.join(RAIZ, dir)).filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f));
const VIEWS = listar('src/Views', '.html');
const CSS = listar('public/css', '.css');
const SCRIPTS = listar('public/scripts', '.js');

/** Texto visível de um HTML: sem <script>, <style> e comentários. */
function textoVisivel(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ');
}

describe('Botões e formas', () => {
  test('nenhum CSS usa raio de pílula (999px / 9999px)', () => {
    const achados = CSS.filter((f) => /border-radius:\s*9{3,4}px/.test(ler(f)));
    expect(achados).toEqual([]);
  });
});

describe('Sem emoji como ícone', () => {
  test('páginas, scripts e e-mails não têm emoji', () => {
    const arquivos = [...VIEWS, ...SCRIPTS, 'public/offline.html', 'src/utils/emailService.js', 'src/utils/emailTemplate.js'];
    const achados = arquivos.filter((f) => /\p{Extended_Pictographic}/u.test(ler(f)));
    expect(achados).toEqual([]);
  });
});

describe('Sem travessões nos textos', () => {
  test.each(['landing.html', 'privacidade.html', 'termos.html', 'cookies.html', 'reembolso.html'])('%s não tem travessão (— ou –) nem no texto nem nos metadados', (arq) => {
    expect(ler('src/Views', arq)).not.toMatch(/[—–]/);
  });

  test('mensagens de e-mail e dicas ao usuário não usam travessão', () => {
    expect(ler('src/utils/emailTemplate.js')).not.toContain("'— NutritionLite'");
    expect(ler('src/services/metasDiarias.js')).not.toMatch(/kcal —/);
  });
});

describe('Animação contida', () => {
  test('nenhum CSS (exceto o mascote Salus) tem animação infinita além de indicadores de carregamento', () => {
    // spin e rotate: indicadores de carregamento; corre: faixa de alimentos da landing (para com prefers-reduced-motion)
    const permitidas = /animation:\s*(spin|rotate|corre)\b/;
    const achados = [];
    for (const f of CSS.filter((x) => !x.endsWith('salus-guia.css'))) {
      for (const linha of ler(f).split(/\r?\n/)) {
        if (/animation[^;]*infinite/.test(linha) && !permitidas.test(linha)) achados.push(`${f}: ${linha.trim().slice(0, 80)}`);
      }
    }
    expect(achados).toEqual([]);
  });

  test('sem gradiente animado, brilho passando, texto com gradiente nem efeito de digitação', () => {
    const css = CSS.map((f) => ler(f)).join('\n');
    expect(css).not.toMatch(/@keyframes\s+(gradientShift|shine|float|wiggle|pulse-soft)\b/);
    expect(ler('public/scripts/landing.js')).not.toMatch(/typingEffect|setInterval/);
  });

  test('respeita prefers-reduced-motion', () => {
    expect(ler('public/css/tokens.css')).toContain('prefers-reduced-motion');
  });

  test('sem cursor customizado nem rastro do mouse', () => {
    const tudo = [...CSS, ...SCRIPTS].map((f) => ler(f)).join('\n');
    expect(tudo).not.toMatch(/cursor:\s*url\(/);
    expect(tudo).not.toMatch(/addEventListener\(['"]mousemove/);
  });
});

describe('Imagens', () => {
  test('os cards não usam foto de banco (Unsplash) e a landing não carrega imagens de terceiros além da listada', () => {
    const css = ler('public/css/landing.css');
    expect(css).not.toContain('unsplash.com');
    const externas = css.match(/url\(['"]?https?:\/\/[^)'"]+/g) || [];
    expect(externas.every((u) => u.includes('images.pexels.com'))).toBe(true);
  });
});

describe('Favicon e ícones', () => {
  test('favicon.ico é um ICO válido com 3 tamanhos e o PNG de 32 px existe', () => {
    const ico = fs.readFileSync(path.join(RAIZ, 'public', 'favicon.ico'));
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    expect(fs.existsSync(path.join(RAIZ, 'public/icons/favicon-32.png'))).toBe(true);
  });

  test.each(VIEWS)('%s declara favicon e apple-touch-icon', (arq) => {
    const html = ler(arq);
    expect(html).toContain('rel="icon"');
    expect(html).toContain('rel="apple-touch-icon"');
  });

  test('o servidor entrega /favicon.ico', async () => {
    const r = await request(app).get('/favicon.ico');
    expect(r.status).toBe(200);
  });
});

describe('Domínio centralizado', () => {
  test('nenhum arquivo do código fixa onrender.com, vercel.app, netlify.app ou lovable.app', () => {
    const achados = [];
    const varrer = (dir) => {
      for (const f of fs.readdirSync(path.join(RAIZ, dir))) {
        const rel = path.join(dir, f);
        if (fs.statSync(path.join(RAIZ, rel)).isDirectory()) varrer(rel);
        else if (/\.(js|html|json|webmanifest)$/.test(f) && /(onrender\.com|vercel\.app|netlify\.app|lovable\.app)/.test(ler(rel))) achados.push(rel);
      }
    };
    varrer('src');
    varrer('public');
    expect(achados).toEqual([]);
  });

  test('urlBase segue a precedência BASE_URL, APP_URL, PUBLIC_URL e tira a barra final', () => {
    const antes = { ...process.env };
    try {
      const { urlBase } = require('../src/config/urls');
      delete process.env.BASE_URL; delete process.env.APP_URL; delete process.env.PUBLIC_URL;
      expect(urlBase()).toBe('http://localhost:3000');
      process.env.PUBLIC_URL = 'https://c.exemplo.com/';
      expect(urlBase()).toBe('https://c.exemplo.com');
      process.env.APP_URL = 'https://b.exemplo.com';
      expect(urlBase()).toBe('https://b.exemplo.com');
      process.env.BASE_URL = 'https://a.exemplo.com//';
      expect(urlBase()).toBe('https://a.exemplo.com');
    } finally {
      process.env = antes;
    }
  });
});

describe('Landing: conteúdo verdadeiro', () => {
  let html;
  beforeAll(async () => { html = (await request(app).get('/')).text; });

  test('o título é concreto e o texto de apoio diz o que o produto é e para quem', () => {
    expect(textoVisivel(html.match(/<h1[^>]*>[\s\S]*?<\/h1>/)[0])).toMatch(/O que você comeu\.\s*O que falta pra meta\.\s*Quanto custa\s+a semana\./);
    expect(textoVisivel(html)).toMatch(/diário alimentar para quem treina/i);
    expect(html).not.toMatch(/Transforme|revolução|Seu bem-estar começa/i);
  });

  test('a página tem atalho para o conteúdo, um único h1 e a imagem do app com texto alternativo', () => {
    expect(html).toMatch(/<a class="pular" href="#principal">/);
    expect(html).toContain('<main id="principal">');
    expect((html.match(/<h1[ >]/g) || []).length).toBe(1);
    expect(html).toMatch(/class="celular" role="img" aria-label="[^"]{20,}"/);
    expect((html.match(/<img class="tela[^>]*src="\/imgs\/app\/passo-\d\.jpg"[^>]*width="\d+"[^>]*height="\d+"/g) || []).length).toBe(3);
  });

  test('não afirma o que não é verdade: equipe de nutricionistas, especialistas, número de WhatsApp de exemplo', () => {
    const t = textoVisivel(html);
    expect(t).not.toMatch(/nutricionistas experientes|nossa equipe|acompanhamento de especialistas/i);
    expect(html).not.toContain('5511999999999');
    expect(html).toContain('instagram.com/nutritionliteapp');
  });

  test('não tem depoimentos, métricas nem contadores inventados', () => {
    const t = textoVisivel(html);
    expect(t).not.toMatch(/depoimento|clientes satisfeitos|\+\s?\d{2,}[\d.]*\s*(clientes|usuários)|\d+% de satisfação|restam \d+|vagas/i);
    expect(html).not.toMatch(/★|⭐/);
  });

  test('rodapé: ano automático, sem marcador solto, com links de privacidade e termos', () => {
    expect(html).not.toContain('__ANO__');
    expect(html).toContain(`&copy; ${new Date().getFullYear()} NutritionLite`);
    expect(html).toContain('href="/privacidade"');
    expect(html).toContain('href="/termos"');
  });

  test('HTML sem tags soltas que sobraram da versão antiga', () => {
    expect(html).not.toContain('formsContainer');
    expect(html).not.toMatch(/<\/ul>\s*<\/svg>/);
  });

  test('tem title, description, canonical e idioma pt-BR', () => {
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toMatch(/<title>[^<]{20,}<\/title>/);
    expect(html).toMatch(/name="description" content="[^"]{60,}"/);
    expect(html).toContain('rel="canonical"');
  });
});

describe('Todas as páginas', () => {
  test.each(VIEWS)('%s tem title e meta description', (arq) => {
    const html = ler(arq);
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect(html).toMatch(/name="description" content="[^"]+"/);
  });
});

describe('Páginas legais (LGPD e termos)', () => {
  test.each(['/privacidade', '/termos', '/cookies', '/reembolso'])('%s responde 200, com data e ano automático', async (rota) => {
    const r = await request(app).get(rota);
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/Última atualização: \d{1,2} de [a-zç]+ de \d{4}/);
    expect(r.text).not.toContain('__ANO__');
    expect(r.text).toContain(`${new Date().getFullYear()} NutritionLite`);
  });

  test('nenhuma página legal tem campo por preencher, e o responsável está identificado', () => {
    for (const pagina of ['privacidade', 'termos', 'cookies', 'reembolso']) {
      expect(ler(`src/Views/${pagina}.html`)).not.toMatch(/class="preencher"|\[[A-ZÇÃÕÉ][^\]]+\]/);
    }
    expect(textoVisivel(ler('src/Views/privacidade.html'))).toMatch(/Controlador:\s+Miguel Fidelis de Jesus/);
    expect(textoVisivel(ler('src/Views/termos.html'))).toContain('foro de Itapevi/SP');
  });

  test('nenhuma página legal publica CPF', () => {
    for (const pagina of ['privacidade', 'termos', 'cookies', 'reembolso']) {
      expect(ler(`src/Views/${pagina}.html`)).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}|\bCPF\b/);
    }
  });

  test('os textos dizem o que o serviço realmente faz: gratuito, hospedado no Render, prazos de guarda', () => {
    expect(textoVisivel(ler('src/Views/termos.html'))).toMatch(/não há planos pagos/);
    expect(textoVisivel(ler('src/Views/reembolso.html'))).toMatch(/não tem planos pagos, então não há valores a reembolsar/);
    const privacidade = textoVisivel(ler('src/Views/privacidade.html'));
    expect(privacidade).toContain('Render');
    expect(privacidade).toMatch(/até 7 dias/);
    expect(privacidade).toMatch(/até 90 dias/);
  });

  test('/termos.html redireciona para /termos', async () => {
    const r = await request(app).get('/termos.html');
    expect(r.status).toBe(301);
    expect(r.headers.location).toBe('/termos');
  });

  test('a política de privacidade cobre o essencial da LGPD e não diz o que é falso', () => {
    const t = textoVisivel(ler('src/Views/privacidade.html'));
    for (const termo of ['Controlador', 'Encarregado', 'Bases legais', 'transferência internacional', 'ANPD', 'art. 18', 'Cookies']) {
      expect(t).toContain(termo);
    }
    expect(t).toMatch(/foto de perfil[^.]*guardada/i); // a foto de perfil É armazenada
    expect(t).not.toMatch(/sessões que expiram em 1 hora/);
  });

  test('os termos cobrem conta, uso aceitável, IA, saúde, responsabilidade, encerramento e foro', () => {
    const t = textoVisivel(ler('src/Views/termos.html'));
    for (const termo of ['Sua conta', 'Uso aceitável', 'Inteligência artificial', 'Aviso de saúde', 'Responsabilidade', 'Encerramento', 'foro']) {
      expect(t).toContain(termo);
    }
  });

  test('cadastro, perfil e rodapé apontam para os dois documentos', () => {
    expect(ler('src/Views/login.html')).toContain('href="/termos"');
    expect(ler('src/Views/perfil.html')).toContain('href="/termos"');
    expect(ler('src/Views/privacidade.html')).toContain('href="/termos"');
  });
});

describe('Legibilidade (contraste WCAG AA, mínimo 4,5:1 para texto)', () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const razao = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const TOM_DO_APP = '#dcf0ea'; // fundo esverdeado das telas logadas (o cinza fraco passava no branco, mas não aqui)

  test.each([
    ['texto de apoio (--nl-ink-500)', '#475569', TOM_DO_APP],
    ['texto de apoio sobre branco', '#475569', '#ffffff'],
    ['botão com texto branco (--nl-action)', '#ffffff', '#047857'],
    ['cabeçalho da ficha, ponto mais claro do degradê', '#ffffff', '#047857'],
    ['item ativo do menu (--nl-txt-800 sobre --nl-primary-light)', '#065f46', '#d1fae5'],
    ['tinta sobre papel', '#06281b', '#f2fcf6'],
    ['tinta suave sobre papel', '#35574a', '#f2fcf6'],
    ['tinta suave sobre papel-2', '#35574a', '#e2f6ea'],
    ['ação (esmeralda) como texto sobre papel', '#047857', '#f2fcf6'],
    ['floresta sobre menta (campo de cor)', '#06281b', '#55e098'],
    ['floresta sobre limão (campo de cor)', '#06281b', '#ffe14d'],
    ['texto claro sobre floresta', '#f1faf5', '#06281b'],
    ['menta como texto sobre floresta', '#55e098', '#06281b'],
    ['limão como texto sobre floresta', '#ffe14d', '#06281b'],
    ['menta clara (apoio) sobre floresta', '#c8f7dc', '#06281b'],
    ['menta clara (apoio) sobre floresta-2 (chips do prato)', '#c8f7dc', '#0d3b2a'],
    ['texto claro sobre floresta-2', '#f1faf5', '#0d3b2a'],
    ['tinta no tema escuro', '#f1faf5', '#07140f'],
    ['tinta suave no tema escuro', '#b2cfc0', '#07140f'],
    ['botão de perigo (--nl-danger) sobre branco', '#b91c1c', '#ffffff'],
  ])('%s passa de 4,5:1', (_nome, fg, bg) => {
    expect(razao(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  test('os tokens do CSS usam essas cores (e não voltam para o cinza fraco)', () => {
    expect(ler('public/css/tokens.css')).toMatch(/--nl-ink-500:\s*#475569/);
    expect(ler('public/css/dashboard.css')).toMatch(/--text-muted:\s*#475569/);
    expect(ler('public/css/ficha-alimentar.css')).toMatch(/\.header \{ background: linear-gradient\(135deg, #065f46 0%, #047857 100%\)/);
  });

  test('a vitrine (landing e telas de entrada) usa só tokens: sem cor literal, sombra, blur ou degradê', () => {
    for (const arq of ['public/css/landing.css', 'public/css/login.css']) {
      const css = ler(arq).replace(/\/\*[\s\S]*?\*\//g, '');
      const literais = (css.match(/#[0-9a-fA-F]{3,8}\b/g) || []);
      expect({ arq, literais }).toEqual({ arq, literais: [] });
      expect({ arq, achou: /box-shadow\s*:(?!\s*none)|backdrop-filter|gradient\(/.test(css) }).toEqual({ arq, achou: false });
    }
  });

  test('o texto da landing não fica sobre foto: o hero mostra o print do app e o CSS não carrega imagem de fundo', () => {
    const css = ler('public/css/landing.css');
    expect(css).not.toMatch(/background(-image)?\s*:[^;]*url\(/);
    for (const n of [1, 2, 3]) expect(fs.existsSync(path.join(__dirname, '..', `public/imgs/app/passo-${n}.jpg`))).toBe(true);
  });

  test('as cores de papel, tinta e campos de cor nos tokens são as testadas aqui, e a borda de campo passa de 3:1', () => {
    const tokens = ler('public/css/tokens.css');
    for (const [nome, hex] of [['--nl-paper', '#f2fcf6'], ['--nl-paper-2', '#e2f6ea'], ['--nl-ink', '#06281b'], ['--nl-ink-soft', '#35574a'], ['--nl-edge', '#6a8a7a'], ['--nl-mark', '#55e098'], ['--nl-forest', '#06281b'], ['--nl-forest-2', '#0d3b2a'], ['--nl-field-mint', '#55e098'], ['--nl-lemon', '#ffe14d'], ['--nl-on-forest', '#f1faf5']]) {
      expect(tokens).toMatch(new RegExp(nome + ':\\s*' + hex));
    }
    expect(razao('#6a8a7a', '#f2fcf6')).toBeGreaterThanOrEqual(3);
    expect(razao('#6f8f7f', '#07140f')).toBeGreaterThanOrEqual(3);
  });

  test('botão de perigo não usa opacidade (ela derrubava o contraste)', () => {
    expect(ler('public/css/perfil.css')).not.toMatch(/\.btn-danger\s*\{[^}]*opacity/);
  });
});

describe('Sem recursos de terceiros carregados pelo navegador (LGPD e segurança)', () => {
  const fs = require('fs');
  const path = require('path');
  const raiz = path.join(__dirname, '..');
  const lerTodos = (dir, ext) =>
    fs.readdirSync(path.join(raiz, dir)).filter((f) => ext.test(f)).map((f) => [`${dir}/${f}`, fs.readFileSync(path.join(raiz, dir, f), 'utf8')]);

  test.each([...lerTodos('src/Views', /\.html$/), ...lerTodos('public/css', /\.css$/), ...lerTodos('public/scripts', /\.js$/)])(
    '%s não aponta para CDN, fontes ou imagens de terceiros',
    (arq, conteudo) => {
      expect({ arq, achou: conteudo.match(/(?:src|href)=["']https?:\/\/(?:unpkg|cdn\.jsdelivr|cdnjs|fonts\.g|cdn-icons|images\.pexels)[^"']*|url\(['"]?https?:\/\/(?:images\.pexels|fonts\.g)[^)]*/g) }).toEqual({ arq, achou: null });
    }
  );

  test('os arquivos servidos localmente existem', () => {
    for (const f of ['vendor/boxicons/css/boxicons.min.css', 'vendor/boxicons/fonts/boxicons.woff2', 'vendor/marked.min.js', 'vendor/purify.min.js', 'imgs/app/passo-1.jpg', 'imgs/app/passo-2.jpg', 'imgs/app/passo-3.jpg', 'fonts/BricolageGrotesque-Bold.ttf', 'fonts/BricolageGrotesque-OFL.txt', 'fonts/InstrumentSerif-Italic.ttf', 'fonts/InstrumentSerif-OFL.txt', 'fonts/DMMono-Regular.ttf', 'fonts/DMMono-OFL.txt']) {
      expect({ f, existe: fs.existsSync(path.join(raiz, 'public', f)) }).toEqual({ f, existe: true });
    }
  });
});

describe('Páginas de cookies e reembolso', () => {
  const fs = require('fs');
  const path = require('path');
  const ler = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

  test('/cookies lista só o que o código realmente usa e diz que não há rastreamento', () => {
    const html = ler('src/Views/cookies.html');
    expect(html).toMatch(/não usa<\/strong> cookies de publicidade/);
    for (const item of ['token de login', 'cookie de segurança do login social', 'service worker']) expect(html).toContain(item);
    expect(html).not.toMatch(/google-analytics|googletagmanager|fbq\(/i);
  });

  test('/reembolso cita o arrependimento de 7 dias (CDC art. 49) e não deixa nada por preencher', () => {
    const html = ler('src/Views/reembolso.html');
    expect(html).toMatch(/7 dias corridos/);
    expect(html).toMatch(/art\. 49/);
    expect(html).not.toMatch(/class="preencher"/);
  });

  test('rodapé da landing liga para cookies e reembolso', () => {
    const html = ler('src/Views/landing.html');
    expect(html).toContain('href="/cookies"');
    expect(html).toContain('href="/reembolso"');
  });
});
