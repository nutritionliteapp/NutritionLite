/**
 * Páginas e arquivos abertos, sem login e sem banco: tabela de calorias por alimento, calculadora,
 * robots.txt, sitemap.xml e llms.txt (para o site ser encontrado em buscadores e assistentes).
 */
const express = require('express');
const taco = require('../services/tacoPublica');
const { calcularMetas, NIVEIS_ATIVIDADE } = require('../services/metasDiarias');

const FIXAS = ['/', '/alimentos', '/calculadora', '/taco', '/noticias', '/privacidade', '/termos', '/cookies', '/reembolso'];

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v, casas = 1) => (v === null ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: casas }));

/* Dados estruturados: o "<" vira \u003c para nenhum texto conseguir fechar o <script>. */
const jsonLd = (dados) => `<script type="application/ld+json">${JSON.stringify(dados).replace(/</g, '\\u003c')}</script>`;

function llmsTxt(base) {
  return `# NutritionLite

> Diário alimentar com foto, leitor de rótulos, cardápio dentro do orçamento e a Salus, assistente de IA. Para quem treina e quer comer melhor gastando pouco. Em português do Brasil.

O conteúdo é educativo e não substitui nutricionista ou médico.

## Páginas abertas

- [Apresentação](${base}/): o que o NutritionLite faz.
- [Tabela de calorias](${base}/alimentos): calorias e macros por 100 g, com os valores da Tabela TACO (NEPA/Unicamp).
- [Calculadora de calorias por dia](${base}/calculadora): estimativa sem cadastro, para adultos.
- [Busca na Tabela TACO](${base}/taco): procure um alimento e veja os valores na porção.
- [Notícias de nutrição](${base}/noticias): matérias de feeds públicos, com link para a fonte.

## Sobre o serviço

- [Privacidade](${base}/privacidade)
- [Termos de uso](${base}/termos)
`;
}

function pagina({ base, titulo, descricao, canonico, corpo, dados }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descricao)}">
  <link rel="canonical" href="${esc(canonico)}">
  <meta property="og:title" content="${esc(titulo)}">
  <meta property="og:description" content="${esc(descricao)}">
  <meta property="og:url" content="${esc(canonico)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="NutritionLite">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:image" content="${esc(base)}/imgs/og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">${dados ? `\n  ${jsonLd(dados)}` : ''}
  <script src="/scripts/theme.js"></script>
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/publico.css">
  <link rel="stylesheet" href="/css/tema.css?v=20261215">
  <link rel="icon" href="/favicon.ico" sizes="48x48">
</head>
<body>
  <header class="pub-topo">
    <a class="pub-marca" href="/"><img src="/imgs/logos/logo.png" alt="" width="32" height="32"> NutritionLite</a>
    <nav aria-label="Principal"><a href="/alimentos">Alimentos</a><a href="/calculadora">Calculadora</a><a class="pub-botao" href="/login#cadastro">Criar conta</a></nav>
  </header>
  <main class="pub">
${corpo}
  </main>
  <footer class="pub-rodape">Conteúdo educativo, não substitui nutricionista. <a href="/privacidade">Privacidade</a> <a href="/termos">Termos</a></footer>
</body>
</html>`;
}

function paginaLista(base) {
  const grupos = new Map();
  for (const a of taco.carregar().lista) {
    const letra = a.slug[0].toUpperCase();
    if (!grupos.has(letra)) grupos.set(letra, []);
    grupos.get(letra).push(a);
  }
  const indice = [...grupos.keys()].map((l) => `<a href="#letra-${l}">${l}</a>`).join('');
  const blocos = [...grupos]
    .map(([l, itens]) => `<section id="letra-${l}"><h2>${l}</h2><ul class="pub-lista">${itens.map((a) => `<li><a href="/alimento/${a.slug}">${esc(a.nome)}</a><span>${fmt(a.kcal, 0)} kcal</span></li>`).join('')}</ul></section>`)
    .join('\n');
  return pagina({
    base,
    titulo: 'Tabela de calorias dos alimentos (TACO) | NutritionLite',
    descricao: 'Calorias, proteínas, carboidratos e gorduras de alimentos brasileiros por 100 g, com os valores da Tabela TACO (NEPA/Unicamp).',
    canonico: `${base}/alimentos`,
    corpo: `    <h1>Tabela de calorias</h1>
    <p class="pub-apoio">${taco.carregar().lista.length} alimentos, com valores por 100 g da Tabela TACO.</p>
    <nav class="pub-letras" aria-label="Letras">${indice}</nav>
${blocos}`,
  });
}

function paginaAlimento(base, a) {
  const nome = a.nome;
  const porcoes = [50, 100, 150, 200];
  const linhas = [['Calorias', a.kcal, 'kcal', 0], ['Proteína', a.proteina, 'g', 1], ['Carboidrato', a.carboidratos, 'g', 1], ['Gordura', a.gordura, 'g', 1], ['Fibra', a.fibra, 'g', 1], ['Cálcio', a.calcio, 'mg', 0], ['Ferro', a.ferro, 'mg', 1], ['Sódio', a.sodio, 'mg', 0]];
  const tabela = linhas
    .map(([rotulo, v, un, casas]) => `<tr><th scope="row">${rotulo}</th>${porcoes.map((p) => `<td>${v === null ? '–' : `${fmt((v * p) / 100, casas)} ${un}`}</td>`).join('')}</tr>`)
    .join('');
  const outros = taco.parecidos(a);
  return pagina({
    base,
    dados: {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Tabela de calorias', item: `${base}/alimentos` },
        { '@type': 'ListItem', position: 2, name: nome, item: `${base}/alimento/${a.slug}` },
      ],
    },
    titulo: `Calorias de ${nome.toLowerCase()} (100 g) | NutritionLite`,
    descricao: `${nome}: ${fmt(a.kcal, 0)} kcal, ${fmt(a.proteina)} g de proteína, ${fmt(a.carboidratos)} g de carboidrato e ${fmt(a.gordura)} g de gordura em 100 g. Fonte: Tabela TACO.`,
    canonico: `${base}/alimento/${a.slug}`,
    corpo: `    <p class="pub-trilha"><a href="/alimentos">Tabela de calorias</a></p>
    <h1>${esc(nome)}</h1>
    <p class="pub-kcal"><strong>${fmt(a.kcal, 0)}</strong> kcal em 100 g</p>
    <div class="pub-rolagem"><table>
      <caption>Valores por porção</caption>
      <thead><tr><th scope="col">Nutriente</th>${porcoes.map((p) => `<th scope="col">${p} g</th>`).join('')}</tr></thead>
      <tbody>${tabela}</tbody>
    </table></div>
    <p class="pub-fonte">Fonte: Tabela Brasileira de Composição de Alimentos (TACO), NEPA/Unicamp. "–" quer dizer que a tabela não informa o valor.</p>
    <section class="pub-chamada">
      <h2>Quer saber quanto isso pesa no seu dia?</h2>
      <p>Registre no diário e acompanhe suas metas de calorias e macros.</p>
      <a class="pub-botao" href="/login#cadastro">Criar conta</a>
    </section>
${outros.length ? `    <h2>Alimentos parecidos</h2>\n    <ul class="pub-lista">${outros.map((o) => `<li><a href="/alimento/${o.slug}">${esc(o.nome)}</a><span>${fmt(o.kcal, 0)} kcal</span></li>`).join('')}</ul>` : ''}`,
  });
}

module.exports = function publicoRoutes(enderecoBase) {
  const router = express.Router();
  const cache = (res) => res.set('Cache-Control', 'public, max-age=3600');

  router.get('/robots.txt', (req, res) => {
    cache(res).type('text/plain').send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${enderecoBase(req)}/sitemap.xml\n`);
  });

  router.get('/llms.txt', (req, res) => {
    cache(res).type('text/plain').send(llmsTxt(enderecoBase(req)));
  });

  router.get('/sitemap.xml', (req, res) => {
    const base = enderecoBase(req);
    const urls = FIXAS.concat(taco.carregar().lista.map((a) => `/alimento/${a.slug}`));
    cache(res)
      .type('application/xml')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(base + u)}</loc></url>`).join('\n')}\n</urlset>\n`);
  });

  router.get('/alimentos', (req, res) => cache(res).type('html').send(paginaLista(enderecoBase(req))));

  router.get('/alimento/:slug', (req, res, next) => {
    const alimento = taco.carregar().porSlug.get(req.params.slug);
    if (!alimento) return next();
    return cache(res).type('html').send(paginaAlimento(enderecoBase(req), alimento));
  });

  router.get('/calculadora', (req, res) => {
    const base = enderecoBase(req);
    cache(res).type('html').send(
      pagina({
        base,
        titulo: 'Calculadora de calorias por dia | NutritionLite',
        descricao: 'Calcule quantas calorias, proteínas, carboidratos e gorduras comer por dia para perder peso, ganhar massa ou manter. Grátis e sem cadastro.',
        canonico: `${base}/calculadora`,
        corpo: `    <h1>Calculadora de calorias</h1>
    <p class="pub-apoio">Uma estimativa para o seu dia, sem cadastro. Nada do que você digitar é guardado.</p>
    <form class="pub-form" id="calcForm">
      <label>Peso (kg)<input type="number" name="peso" min="30" max="300" step="0.1" required inputmode="decimal"></label>
      <label>Altura (cm)<input type="number" name="altura" min="120" max="230" required inputmode="numeric"></label>
      <label>Idade<input type="number" name="idade" min="18" max="100" required inputmode="numeric"></label>
      <label>Sexo (opcional)<select name="sexo"><option value="">Prefiro não dizer</option><option value="F">Feminino</option><option value="M">Masculino</option></select></label>
      <label>Atividade<select name="nivel_atividade"><option value="sedentario">Quase não me exercito</option><option value="leve">1 a 3 vezes por semana</option><option value="moderado" selected>3 a 5 vezes por semana</option><option value="intenso">6 a 7 vezes por semana</option></select></label>
      <label>Objetivo<select name="objetivo"><option value="perder_peso">Perder peso</option><option value="ganhar_massa">Ganhar massa</option><option value="manter_saude" selected>Manter a saúde</option></select></label>
      <button type="submit" class="pub-botao">Calcular</button>
    </form>
    <section class="pub-resultado" id="calcResultado" aria-live="polite" hidden></section>
    <p class="pub-fonte">Cálculo de Mifflin-St Jeor com fator de atividade. É uma estimativa educativa, não uma prescrição.</p>
    <script src="/scripts/calculadora.js" defer></script>`,
      })
    );
  });

  router.post('/api/publico/calculadora', (req, res) => {
    const { peso, altura, idade, sexo, objetivo, nivel_atividade: atividade } = req.body || {};
    // a fórmula é para adultos; nos extremos ela dá valores sem sentido, então a calculadora pública fica numa faixa segura
    const dentro = (v, min, max) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= min && n <= max; };
    if (!dentro(peso, 30, 300) || !dentro(altura, 120, 230) || !dentro(idade, 18, 100)) {
      res.set('Cache-Control', 'no-store');
      return res.status(400).json({ mensagem: 'Confira peso (30 a 300 kg), altura (120 a 230 cm) e idade (18 a 100 anos). A calculadora é para adultos.' });
    }
    const metas = calcularMetas({
      peso,
      altura,
      idade,
      sexo,
      objetivo,
      nivel_atividade: NIVEIS_ATIVIDADE.includes(atividade) ? atividade : undefined,
    });
    res.set('Cache-Control', 'no-store');
    if (!metas) return res.status(400).json({ mensagem: 'Confira peso (20 a 400 kg), altura (100 a 250 cm) e idade (10 a 110).' });
    return res.status(200).json(metas);
  });

  return router;
};
