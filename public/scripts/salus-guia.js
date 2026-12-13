/*
 * Salus, a mascote do NutritionLite, ensina o site.
 *
 *  - Tutorial de início (7 passos): abre sozinho na 1ª visita da página inicial (antes do login) e na 1ª entrada
 *    em /home (quem chegou direto pelo login). Termina chamando para criar conta / completar o perfil.
 *  - Dica por área: na 1ª vez que a pessoa entra em cada área (Diário, Rótulos, Cardápio…), um cartão curto
 *    mostra como usar e destaca o campo certo da tela.
 *  - Botão de ajuda (canto da tela): rever as dicas da área ou o tutorial completo, quando quiser.
 *
 * Só guarda no aparelho (localStorage) o que já foi visto; não envia nada ao servidor.
 * Todo texto vem deste arquivo (nada digitado pelo usuário vai para innerHTML).
 * O mascote é a imagem oficial (public/imgs/salus) com olhos e boca desenhados em SVG por cima, por isso muda de
 * expressão sem alterar o personagem.
 */
(function () {
  'use strict';

  if (window.NLSalus) return;

  /* Tudo que é "já vi" fica por conta (id do usuário no token): cada pessoa vê o tutorial uma vez, em qualquer aparelho que use. */
  var BASE_TOUR = 'nl_salus_tour';
  var BASE_DICAS = 'nl_salus_dicas';
  var BASE_OFF = 'nl_salus_off';
  var BASE_AVISO = 'nl_salus_aviso';
  var COR = '#003b1e';
  var IMG = '/imgs/salus/salus-base.webp';

  /* ---------- armazenamento e sessão ---------- */
  function ler(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* sem storage: só não lembra */ } }

  /** Dados do token ainda válido, ou null (visitante / sessão expirada). */
  function sessao() {
    var token = ler('token');
    if (!token) return null;
    try {
      var p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return !p.exp || p.exp * 1000 > Date.now() ? p : null;
    } catch (_) { return null; }
  }
  function logado() { return !!sessao(); }
  function chave(base) { var s = sessao(); return base + '_' + (s && s.id ? s.id : 'visitante'); }

  function dicasVistas() { try { return JSON.parse(ler(chave(BASE_DICAS)) || '{}') || {}; } catch (_) { return {}; } }
  function marcarDica(pagina) { var v = dicasVistas(); v[pagina] = 1; gravar(chave(BASE_DICAS), JSON.stringify(v)); }
  function marcarTour() { gravar(chave(BASE_TOUR), '1'); }
  function pagina() { return (location.pathname.replace(/\/+$/, '') || '/').replace(/\.html$/, ''); }
  /** Tira um painel com a animação de saída (movimento.js); sem ela, remove na hora. */
  function sairAnimado(el) {
    if (window.NLMovimento && window.NLMovimento.remover) window.NLMovimento.remover(el);
    else el.remove();
  }

  function reduzMovimento() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /* ---------- conteúdo ---------- */
  var DEMO = {
    diario:
      '<div class="sg-mock"><div class="sg-anel" style="--p:62"><b>1.240</b><small>de 2.000 kcal</small></div>' +
      '<div class="sg-barras"><span>Proteína<i style="--w:72%"></i></span><span>Carboidrato<i style="--w:55%"></i></span><span>Gordura<i style="--w:48%"></i></span></div></div>',
    rotulos:
      '<div class="sg-mock"><div class="sg-nota">72</div><div><div class="sg-selos"><span class="sg-selo">ALTO EM SÓDIO</span><span class="sg-selo">ALTO EM AÇÚCAR</span><span class="sg-selo sg-selo--nova">NOVA 4</span></div>' +
      '<div class="sg-mini" style="margin-top:6px">Nota de saudabilidade, alertas e grau de processamento</div></div></div>',
    cardapio:
      '<div class="sg-mock"><div><div class="sg-mini">Orçamento da semana</div><div class="sg-grande">R$ 150</div>' +
      '<div class="sg-dias"><span>Seg</span><span>Ter</span><span>Qua</span><span>Qui</span><span>Sex</span><span>Sáb</span><span>Dom</span></div></div></div>',
    taco:
      '<div class="sg-mock" style="display:block"><div class="sg-busca"><i class="bx bx-search"></i> arroz cozido</div>' +
      '<div class="sg-linha"><span>Arroz, tipo 1, cozido</span><b>128 kcal / 100 g</b></div></div>',
    chat:
      '<div class="sg-mock"><div class="sg-conversa"><div class="sg-balao-ex sg-balao-ex--eu">O que posso comer antes do treino?</div>' +
      '<div class="sg-balao-ex sg-balao-ex--salus">Uma banana com aveia é uma opção leve e rápida de digerir.</div></div></div>',
  };

  function passosTour(estaLogado) {
    var passos = [
      { humor: 'feliz', mov: 'acena', acess: 'estrelas', icone: 'bx-happy-heart-eyes', titulo: 'Oi! Eu sou a Salus',
        texto: 'Sou a mascote e a assistente do NutritionLite. Em menos de um minuto eu te mostro como o site funciona, para você aproveitar tudo desde o primeiro dia.',
        chips: ['7 passos rápidos', 'Dá para pular quando quiser'] },
      { humor: 'normal', mov: 'balanca', icone: 'bx-calendar-check', titulo: 'Diário alimentar', demo: DEMO.diario,
        texto: 'Registre o que você comeu, buscando o alimento ou fotografando o prato. Na hora você vê quanto já consumiu de calorias, proteínas, carboidratos e gorduras em relação à sua meta do dia.',
        chips: ['Foto do prato', 'Busca de alimentos', 'Metas do dia'] },
      { humor: 'surpresa', mov: 'balanca', icone: 'bx-scan', titulo: 'Análise de rótulos', demo: DEMO.rotulos,
        texto: 'Fotografe o rótulo de um produto ou leia o código de barras. Eu mostro a nota de saudabilidade, os selos de alerta da ANVISA e se ele é ultraprocessado.',
        chips: ['Selos da ANVISA', 'Classificação NOVA', 'Comparar produtos'] },
      { humor: 'piscada', mov: 'balanca', icone: 'bx-restaurant', titulo: 'Cardápio semanal', demo: DEMO.cardapio,
        texto: 'Diga quanto você quer gastar na semana e eu monto 7 dias de refeições equilibradas, com a lista de compras. Os preços são estimativas, tá?',
        chips: ['Dentro do orçamento', 'Lista de compras', 'Restrições alimentares'] },
      { humor: 'pensando', mov: 'balanca', acess: 'interrogacao', icone: 'bx-table', titulo: 'Tabela de alimentos', demo: DEMO.taco,
        texto: 'Procure qualquer alimento, com as palavras em qualquer ordem e sem se preocupar com acento, e veja calorias e nutrientes por 100 g. Dá para escolher a base: Brasil (TACO e IBGE), EUA ou Europa.',
        chips: ['TACO e IBGE', 'Valores por 100 g', 'Escolha da região'] },
      { humor: 'dica', mov: 'balanca', acess: 'lampada', icone: 'bx-bot', titulo: 'Converse comigo', demo: DEMO.chat,
        texto: 'No chat da Salus IA você tira dúvidas sobre alimentação. E no Dashboard acompanha a evolução de calorias, macros e peso. Eu explico, mas não substituo nutricionista.',
        chips: ['Chat com IA', 'Dashboard', 'Fichas alimentares'] },
    ];
    if (estaLogado) {
      passos.push({ humor: 'orgulhoso', mov: 'pula', acess: 'estrelas', icone: 'bx-party', titulo: 'Tudo pronto!', final: 'logado',
        texto: 'Comece completando seu perfil com peso, altura, idade e objetivo: com isso eu calculo suas metas diárias. Sempre que você entrar numa área nova, eu apareço com uma dica rápida. E se quiser rever este tutorial, ele fica no seu Perfil.',
        chips: ['Perfil → metas', 'Dicas em cada área', 'Tutorial sempre no Perfil'] });
    } else {
      passos.push({ humor: 'orgulhoso', mov: 'pula', acess: 'estrelas', icone: 'bx-party', titulo: 'Pronto para começar?', final: 'visitante',
        texto: 'Crie sua conta (ou entre) e preencha peso, altura e objetivo no seu perfil: com isso eu calculo suas metas diárias. Sempre que você entrar numa área nova, eu apareço com uma dica rápida.',
        chips: ['Cadastro rápido', 'Entrar com Google ou Facebook'] });
    }
    return passos;
  }

  /* Dicas por área. "alvo" = seletores em ordem; o primeiro que estiver visível ganha o destaque. */
  var DICAS = {
    '/home': [
      { t: 'Seu dia', alvo: ['#diaHome'], x: 'Aqui fica o resumo de hoje: calorias consumidas, sua meta e uma dica minha. Para a barra encher, registre suas refeições no Diário.', humor: 'feliz' },
      { t: 'O menu', alvo: ['.nl-sidebar', '.sidebar'], x: 'O menu leva a todas as áreas: Diário, Rótulos, Salus IA, Cardápio, Dashboard e Tabela TACO. Eu apareço de novo em cada uma que você abrir.', humor: 'piscada' },
    ],
    '/diario': [
      { t: 'Escolha o dia', alvo: ['.dia-nav'], x: 'Use as setas para ver ou preencher dias anteriores. Por padrão você está em hoje.', humor: 'feliz' },
      { t: 'Seu progresso', alvo: ['#resumo', '#semMetas'], x: 'O anel mostra quanto você já comeu da sua meta de calorias, e ao lado ficam os macros. Ainda sem metas? Preencha peso, altura e idade no Perfil.', humor: 'normal' },
      { t: 'Adicione refeições', alvo: ['#refeicoes'], x: 'Em cada refeição, toque no botão de adicionar: dá para fotografar o prato ou buscar o alimento pelo nome e escolher a quantidade.', humor: 'dica', acess: 'lampada' },
    ],
    '/rotulos': [
      { t: 'Fotografe o rótulo', alvo: ['#dropzone'], x: 'Envie até 4 fotos nítidas do rótulo (tabela nutricional e ingredientes). No celular, dá para abrir a câmera na hora.', humor: 'surpresa' },
      { t: 'Ou use o código de barras', alvo: ['#barrasForm'], x: 'Digite ou escaneie o código: o resultado sai na hora, sem foto, para a maioria dos produtos de mercado.', humor: 'feliz' },
      { t: 'O resultado', alvo: ['#btnAnalisar'], x: 'Depois de analisar, você vê a nota, os selos da ANVISA, se é ultraprocessado (NOVA) e o peso do produto nas suas metas de hoje. Dá para salvar no diário ou comparar com outro produto.', humor: 'dica', acess: 'lampada' },
    ],
    '/cardapio': [
      { t: 'Quanto você quer gastar?', alvo: ['#orcamento'], x: 'Informe o orçamento da semana ou use os valores rápidos. Eu monto o cardápio para caber nele.', humor: 'feliz' },
      { t: 'Refeições e restrições', alvo: ['#opcoesRefeicao', '#restricoes'], x: 'Escolha quais refeições quer por dia e, se precisar, avise o que evitar: sem lactose, vegetariano, não gosto de peixe…', humor: 'piscada' },
      { t: 'Gerar e comprar', alvo: ['#btnGerar'], x: 'Ao gerar, você recebe 7 dias de refeições e a lista de compras para copiar ou enviar. Os preços são estimativas, então confira no mercado.', humor: 'dica', acess: 'lampada' },
    ],
    '/taco': [
      { t: 'Busque o alimento', alvo: ['#searchInput'], x: 'Digite o nome em qualquer ordem e sem acento: "carne bovina" ou "bovina carne" dão no mesmo. Eu entendo plural e até nomes populares, como macaxeira.', humor: 'pensando', acess: 'interrogacao' },
      { t: 'Escolha a base', alvo: ['#regiaoCampo', '#regiaoSelect'], x: 'A base principal é a TACO, do Brasil. Aqui você também pode olhar alimentos dos EUA ou da Europa.', humor: 'feliz' },
    ],
    '/chat': [
      { t: 'Pergunte à Salus IA', alvo: ['#centered-input-form', '#input-container'], x: 'Escreva sua dúvida sobre alimentação e eu respondo. Quanto mais detalhe você dá, melhor fica a resposta. É conteúdo educativo, não substitui nutricionista.', humor: 'feliz' },
      { t: 'Nova conversa', alvo: ['#new-chat'], x: 'Quer mudar de assunto? Comece uma nova conversa por aqui.', humor: 'piscada' },
    ],
    '/dashboard': [
      { t: 'Sua evolução', alvo: ['#dbPrincipal'], x: 'Aqui ficam seus números: calorias, divisão de macros, peso ao longo do tempo e metas. Quanto mais você registra no Diário, mais completo ele fica.', humor: 'orgulhoso' },
    ],
    '/ficha': [
      { t: 'Qual é o seu objetivo?', alvo: ['#objetivo-perder'], x: 'Escolha entre perder peso, ganhar massa ou manter. Isso ajuda a montar sua ficha alimentar.', humor: 'feliz' },
      { t: 'Adicione os alimentos', alvo: ['#searchInput'], x: 'Busque os alimentos, informe a quantidade e salve. Depois você acompanha tudo em "Minhas fichas".', humor: 'dica', acess: 'lampada' },
    ],
    '/minhas-fichas': [
      { t: 'Suas fichas', alvo: ['#fichaList'], x: 'Aqui ficam as fichas alimentares que você criou. Dá para abrir cada uma para ver os alimentos e os totais.', humor: 'feliz' },
    ],
    '/perfil': [
      { t: 'Seus dados', alvo: ['#info-card'], x: 'Peso, altura, idade e nível de atividade: com isso eu calculo suas calorias e macros diários.', humor: 'feliz' },
      { t: 'Objetivo e metas', alvo: ['#goals-card'], x: 'Escolha seu objetivo e, se quiser, o peso desejado. As metas do Diário e do Dashboard passam a usar isso.', humor: 'dica', acess: 'lampada' },
      { t: 'Lembretes e aparência', alvo: ['#lembretes-card', '#aparencia-card'], x: 'Ative lembretes de refeição por notificação e escolha o tema claro, escuro ou automático. Seus dados são seus: dá para exportar ou excluir a conta aqui também.', humor: 'piscada' },
    ],
    '/noticias': [
      { t: 'Leituras para o dia a dia', alvo: ['#noticias-hero', '#noticias-grid-nutricao'], x: 'Aqui você acompanha notícias de nutrição e de treino, sempre com a fonte e o link para ler na íntegra.', humor: 'feliz' },
    ],
  };

  /* ---------- mascote (imagem + olhos/boca em SVG) ---------- */
  var OLHO_E = { x: 298, y: 252.5 };
  var OLHO_D = { x: 440, y: 254 };
  var RX = 22.5, RY = 32;

  function elipse(c, rx, ry, extra) {
    return '<ellipse class="sg-pisca" cx="' + c.x + '" cy="' + c.y + '" rx="' + rx + '" ry="' + ry + '" fill="' + COR + '"' + (extra || '') + '/>';
  }
  function arco(c, cima) {
    var y = c.y + 12;
    var ctrl = cima ? c.y - 26 : c.y + 50;
    return '<path d="M' + (c.x - 22) + ' ' + y + ' Q' + c.x + ' ' + ctrl + ' ' + (c.x + 22) + ' ' + y + '" fill="none" stroke="' + COR + '" stroke-width="12" stroke-linecap="round"/>';
  }
  function brilho(c, rx, ry) {
    return elipse(c, rx, ry) + '<circle cx="' + (c.x - 7) + '" cy="' + (c.y - 12) + '" r="7" fill="#fff"/>';
  }
  function sobrancelha(d) { return '<path d="' + d + '" fill="none" stroke="' + COR + '" stroke-width="9" stroke-linecap="round"/>'; }
  var BOCHECHAS =
    '<ellipse cx="266" cy="304" rx="17" ry="10" fill="#a8e8b8" opacity="0.6"/><ellipse cx="474" cy="304" rx="17" ry="10" fill="#a8e8b8" opacity="0.6"/>';

  var BOCA = {
    sorriso: '<path d="M341 297 Q369 330 397 297" fill="none" stroke="' + COR + '" stroke-width="12" stroke-linecap="round"/>',
    aberta: '<path d="M337 294 Q369 350 401 294 Z" fill="' + COR + '" stroke="' + COR + '" stroke-width="6" stroke-linejoin="round"/><ellipse cx="369" cy="313" rx="13" ry="5.5" fill="#4fbf72"/>',
    o: '<ellipse cx="369" cy="313" rx="13" ry="17" fill="' + COR + '"/>',
    onda: '<path d="M346 309 Q359 297 372 308 T398 305" fill="none" stroke="' + COR + '" stroke-width="10" stroke-linecap="round"/>',
    fala: '<g class="sg-b1"><path d="M341 297 Q369 330 397 297" fill="none" stroke="' + COR + '" stroke-width="12" stroke-linecap="round"/></g>' +
          '<g class="sg-b2"><ellipse cx="369" cy="311" rx="18" ry="12" fill="' + COR + '"/><ellipse cx="369" cy="317" rx="9" ry="4" fill="#4fbf72"/></g>',
  };

  var HUMORES = {
    normal: { olhos: elipse(OLHO_E, RX, RY) + elipse(OLHO_D, RX, RY), boca: 'sorriso' },
    feliz: { olhos: arco(OLHO_E, true) + arco(OLHO_D, true), boca: 'aberta' },
    orgulhoso: { olhos: arco(OLHO_E, true) + arco(OLHO_D, true) + BOCHECHAS, boca: 'aberta' },
    piscada: { olhos: elipse(OLHO_E, RX, RY) + arco(OLHO_D, true), boca: 'aberta' },
    surpresa: {
      olhos: brilho(OLHO_E, 25, 36) + brilho(OLHO_D, 25, 36) + sobrancelha('M268 192 Q298 170 328 188') + sobrancelha('M410 188 Q440 170 470 192'),
      boca: 'o',
    },
    pensando: {
      olhos: '<g transform="translate(9 -9)">' + elipse(OLHO_E, RX, RY) + elipse(OLHO_D, RX, RY) + '</g>' + sobrancelha('M270 206 L324 200') + sobrancelha('M414 184 Q442 168 470 186'),
      boca: 'onda',
    },
    dica: { olhos: brilho(OLHO_E, RX + 1, RY + 1) + brilho(OLHO_D, RX + 1, RY + 1), boca: 'aberta' },
  };

  var ACESSORIOS = {
    estrelas:
      '<g class="sg-brilha"><path d="M706 96 l9 24 24 9 -24 9 -9 24 -9 -24 -24 -9 24 -9z" fill="#fde047" stroke="' + COR + '" stroke-width="6" stroke-linejoin="round"/></g>' +
      '<g class="sg-brilha"><path d="M-22 120 l7 19 19 7 -19 7 -7 19 -7 -19 -19 -7 19 -7z" fill="#fde047" stroke="' + COR + '" stroke-width="6" stroke-linejoin="round"/></g>' +
      '<g class="sg-brilha"><path d="M728 330 l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6z" fill="#fde047" stroke="' + COR + '" stroke-width="5" stroke-linejoin="round"/></g>',
    lampada:
      '<g class="sg-brilha"><circle cx="30" cy="40" r="32" fill="#fde047" stroke="' + COR + '" stroke-width="9"/>' +
      '<rect x="14" y="70" width="32" height="20" rx="7" fill="#fff" stroke="' + COR + '" stroke-width="8"/>' +
      '<path d="M-26 6 l-24 -12 M-30 44 l-30 0 M-18 78 l-22 14 M30 -18 l0 -30 M72 4 l22 -18" fill="none" stroke="#f59e0b" stroke-width="8" stroke-linecap="round"/></g>',
    interrogacao:
      '<g><circle cx="40" cy="40" r="38" fill="#fff" stroke="' + COR + '" stroke-width="9"/>' +
      '<text x="40" y="58" text-anchor="middle" font-size="52" font-weight="800" font-family="system-ui,sans-serif" fill="' + COR + '">?</text></g>',
  };

  var contador = 0;
  function criarSalus(inicial) {
    contador++;
    var raiz = document.createElement('div');
    raiz.className = 'sg-salus';
    raiz.innerHTML =
      '<svg viewBox="-70 -70 836 886" role="img" aria-label="Salus, a mascote do NutritionLite" focusable="false">' +
      '<image href="' + IMG + '" x="0" y="0" width="696" height="746"/>' +
      '<g class="sg-olhos"></g><g class="sg-boca"></g><g class="sg-acess"></g></svg>';
    var olhos = raiz.querySelector('.sg-olhos');
    var boca = raiz.querySelector('.sg-boca');
    var acess = raiz.querySelector('.sg-acess');
    var humorAtual = 'normal';
    var falando = false;

    function desenharBoca() {
      boca.innerHTML = falando ? BOCA.fala : BOCA[HUMORES[humorAtual].boca];
    }
    var api = {
      el: raiz,
      humor: function (nome) {
        humorAtual = HUMORES[nome] ? nome : 'normal';
        olhos.innerHTML = HUMORES[humorAtual].olhos;
        desenharBoca();
      },
      falar: function (sim) {
        if (falando === !!sim) return;
        falando = !!sim;
        desenharBoca();
      },
      acessorio: function (nome) { acess.innerHTML = ACESSORIOS[nome] || ''; },
      mover: function (nome) {
        raiz.classList.remove('sg-acena', 'sg-pula', 'sg-balanca');
        void raiz.offsetWidth; // reinicia a animação
        if (nome) raiz.classList.add('sg-' + nome);
      },
    };
    api.humor(inicial || 'normal');
    return api;
  }

  /* ---------- utilidades de DOM ---------- */
  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function botao(classe, texto, aoClicar) {
    var b = criar('button', classe, texto);
    b.type = 'button';
    if (aoClicar) b.addEventListener('click', aoClicar);
    return b;
  }

  /** Escreve o texto aos poucos; as letras que faltam ficam invisíveis, então o cartão não muda de altura. */
  function digitar(p, texto, mascote, aoTerminar) {
    var ja = criar('span');
    var falta = criar('span', 'sg-falta', texto);
    p.textContent = '';
    p.appendChild(ja);
    p.appendChild(falta);
    if (reduzMovimento()) { ja.textContent = texto; falta.textContent = ''; return { pular: function () {}, parar: function () {} }; }
    var i = 0;
    var parado = false;
    mascote.falar(true);
    var timer = setInterval(passo, 17);
    function passo() {
      i += 2;
      if (i >= texto.length) return terminar();
      ja.textContent = texto.slice(0, i);
      falta.textContent = texto.slice(i);
    }
    function terminar() {
      clearInterval(timer);
      if (parado) return;
      parado = true;
      ja.textContent = texto;
      falta.textContent = '';
      mascote.falar(false);
      if (aoTerminar) aoTerminar();
    }
    return {
      pular: terminar,
      parar: function () { clearInterval(timer); parado = true; mascote.falar(false); },
    };
  }

  function visivel(e) {
    if (!e) return false;
    var r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  }
  var alvoAtual = null;
  function limparAlvo() {
    if (alvoAtual) { alvoAtual.classList.remove('sg-alvo'); alvoAtual = null; }
  }
  function destacar(seletores) {
    limparAlvo();
    for (var i = 0; i < (seletores || []).length; i++) {
      var e = document.querySelector(seletores[i]);
      if (visivel(e)) {
        alvoAtual = e;
        e.classList.add('sg-alvo');
        try { e.scrollIntoView({ behavior: reduzMovimento() ? 'auto' : 'smooth', block: 'center' }); } catch (_) { /* navegador antigo */ }
        return;
      }
    }
  }

  var CSS_URL = '/css/salus-guia.css?v=20261215';
  var cssPronto = null;
  function carregarCSS() {
    if (cssPronto) return cssPronto;
    cssPronto = new Promise(function (ok) {
      if (document.querySelector('link[href="' + CSS_URL + '"]')) return ok();
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = CSS_URL;
      l.onload = l.onerror = function () { ok(); };
      document.head.appendChild(l);
    });
    return cssPronto;
  }

  /* ---------- tutorial completo (janela) ---------- */
  var tourAberto = null;

  /** Chuva de confete no passo final (só enfeite; some sozinha e respeita "reduzir movimento"). */
  function confete(palco, ligar) {
    var antigo = palco.querySelector('.sg-confete');
    if (antigo) antigo.remove();
    if (!ligar || reduzMovimento()) return;
    var cores = ['#55e098', '#fde047', '#34d399', '#f9a8d4', '#93c5fd', '#fdba74'];
    var caixa = criar('div', 'sg-confete');
    caixa.setAttribute('aria-hidden', 'true');
    for (var k = 0; k < 26; k++) {
      var c = criar('i');
      c.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      c.style.setProperty('--c', cores[k % cores.length]);
      c.style.setProperty('--d', (1.8 + Math.random() * 1.6).toFixed(2) + 's');
      c.style.setProperty('--a', (Math.random() * 0.7).toFixed(2) + 's');
      c.style.setProperty('--r', (180 + Math.random() * 540).toFixed(0) + 'deg');
      caixa.appendChild(c);
    }
    palco.appendChild(caixa);
  }

  function abrirTour(opcoes) {
    opcoes = opcoes || {};
    return carregarCSS().then(function () {
      fecharTudo();
      var estaLogado = logado();
      var passos = passosTour(estaLogado);
      var atual = 0;
      var digitando = null;
      var antes = document.activeElement;

      var fundo = criar('div', 'sg-fundo');
      var cartao = criar('div', 'sg-cartao');
      cartao.setAttribute('role', 'dialog');
      cartao.setAttribute('aria-modal', 'true');
      cartao.setAttribute('aria-labelledby', 'sgTitulo');
      var palco = criar('div', 'sg-palco');
      var mascote = criarSalus('feliz');
      palco.appendChild(mascote.el);
      var corpo = criar('div', 'sg-corpo');
      var fechar = botao('sg-fechar', '×', function () { encerrar(false); });
      fechar.setAttribute('aria-label', 'Fechar o tutorial');
      var etapa = criar('p', 'sg-etapa');
      var h2 = criar('h2', 'sg-titulo');
      h2.id = 'sgTitulo';
      var icone = criar('span', 'sg-icone');
      icone.setAttribute('aria-hidden', 'true');
      var tituloTxt = criar('span');
      h2.appendChild(icone);
      h2.appendChild(tituloTxt);
      var texto = criar('p', 'sg-texto');
      texto.setAttribute('aria-live', 'polite');
      var demo = criar('div', 'sg-demo');
      var chips = criar('ul', 'sg-chips');
      var rodape = criar('div', 'sg-rodape');
      var pontos = criar('div', 'sg-pontos');
      pontos.setAttribute('role', 'group');
      pontos.setAttribute('aria-label', 'Passos do tutorial');
      var acoes = criar('div', 'sg-acoes');
      var btnPular = botao('sg-btn sg-btn--sec', 'Pular', function () { encerrar(false); });
      var btnVoltar = botao('sg-btn sg-btn--sec', 'Voltar', function () { ir(atual - 1); });
      var btnProx = botao('sg-btn', 'Próximo', function () { avancar(); });
      var acaoCta = function () {};
      var acaoSec = function () {};
      var btnSec = botao('sg-btn sg-btn--sec', 'Agora não', function () { acaoSec(); });
      var btnCta = botao('sg-btn sg-btn--cta', 'Começar', function () { acaoCta(); });
      btnCta.hidden = true;
      var barra = criar('div', 'sg-barra');
      var barraPreench = criar('i');
      barra.appendChild(barraPreench);
      acoes.appendChild(btnPular); acoes.appendChild(btnVoltar); acoes.appendChild(btnSec); acoes.appendChild(btnProx); acoes.appendChild(btnCta);
      rodape.appendChild(pontos); rodape.appendChild(acoes);
      corpo.appendChild(etapa); corpo.appendChild(h2); corpo.appendChild(texto); corpo.appendChild(demo); corpo.appendChild(chips); corpo.appendChild(rodape);
      cartao.appendChild(barra); cartao.appendChild(fechar); cartao.appendChild(palco); cartao.appendChild(corpo);
      fundo.appendChild(cartao);

      var bolinhas = passos.map(function (_, i) {
        var b = botao('', '', function () { ir(i); });
        b.setAttribute('aria-label', 'Ir para o passo ' + (i + 1));
        pontos.appendChild(b);
        return b;
      });

      function avancar() {
        if (digitando && !digitando.terminou) { digitando.pular(); return; }
        if (atual < passos.length - 1) ir(atual + 1);
      }

      function ir(i) {
        if (i < 0 || i >= passos.length) return;
        if (digitando) digitando.parar();
        atual = i;
        var p = passos[i];
        var ultimo = i === passos.length - 1;
        etapa.textContent = 'Passo ' + (i + 1) + ' de ' + passos.length;
        icone.innerHTML = '';
        icone.appendChild(criar('i', 'bx ' + p.icone));
        tituloTxt.textContent = p.titulo;
        demo.innerHTML = p.demo || '';
        chips.innerHTML = '';
        (p.chips || []).forEach(function (c) { chips.appendChild(criar('li', null, c)); });
        mascote.humor(p.humor);
        mascote.acessorio(p.acess);
        mascote.mover(p.mov);
        barraPreench.style.width = ((i + 1) / passos.length * 100) + '%';
        corpo.classList.remove('sg-troca');
        void corpo.offsetWidth; // reinicia a animação de entrada do texto
        corpo.classList.add('sg-troca');
        confete(palco, ultimo);
        bolinhas.forEach(function (b, k) { if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
        btnVoltar.hidden = i === 0;
        btnPular.hidden = ultimo;
        btnProx.hidden = ultimo;
        btnSec.hidden = !ultimo;
        btnCta.hidden = !ultimo;
        if (ultimo) {
          if (p.final === 'logado') {
            btnCta.textContent = 'Começar a explorar';
            acaoCta = function () { encerrar(true); };
            btnSec.textContent = 'Completar meu perfil';
            acaoSec = function () { irPara('/perfil'); };
          } else {
            btnCta.textContent = 'Criar minha conta';
            acaoCta = function () { irPara('/login#cadastro'); };
            btnSec.textContent = 'Já tenho conta';
            acaoSec = function () { irPara('/login'); };
          }
        }
        var d = { terminou: false };
        var t = digitar(texto, p.texto, mascote, function () { d.terminou = true; });
        d.pular = t.pular;
        d.parar = t.parar;
        digitando = d;
        if (reduzMovimento()) d.terminou = true;
        (ultimo ? btnCta : btnProx).focus({ preventScroll: true });
      }

      /* Sai para outra página: o tutorial conta como visto e, se era o automático, o aviso final aparece lá. */
      function irPara(url) {
        marcarTour();
        if (opcoes.primeira) gravar(chave(BASE_AVISO), '1');
        location.href = url;
      }

      function encerrar(concluiu) {
        marcarTour();
        if (digitando) digitando.parar();
        document.removeEventListener('keydown', teclas, true);
        document.documentElement.style.overflow = overflowAntes;
        sairAnimado(fundo);
        tourAberto = null;
        if (antes && antes.focus && document.contains(antes)) { try { antes.focus({ preventScroll: true }); } catch (_) { /* sem foco */ } }
        if (opcoes.primeira) {
          // tutorial automático: a dica desta página já foi dada e a Salus avisa onde rever
          marcarDica(pagina());
          gravar(chave(BASE_AVISO), '1');
          setTimeout(mostrarAviso, 450);
        }
        if (concluiu === true && opcoes.aoConcluir) opcoes.aoConcluir();
      }

      function teclas(e) {
        if (e.key === 'Escape') { e.preventDefault(); encerrar(false); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); avancar(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); ir(atual - 1); }
        else if (e.key === 'Tab') {
          var foco = Array.prototype.filter.call(cartao.querySelectorAll('button, a[href]'), function (b) { return !b.hidden && b.offsetParent !== null; });
          if (!foco.length) return;
          var primeiro = foco[0], ultimoEl = foco[foco.length - 1];
          if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimoEl.focus(); }
          else if (!e.shiftKey && document.activeElement === ultimoEl) { e.preventDefault(); primeiro.focus(); }
          else if (!cartao.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
        }
      }
      fundo.addEventListener('mousedown', function (e) { if (e.target === fundo) encerrar(false); });
      document.addEventListener('keydown', teclas, true);
      var overflowAntes = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      document.body.appendChild(fundo);
      tourAberto = { fechar: function () { encerrar(false); } };
      ir(0);
    });
  }

  /* ---------- dica por área (cartão flutuante) ---------- */
  var dicaAberta = null;

  function abrirDicas(chavePagina, opcoes) {
    opcoes = opcoes || {};
    var lista = DICAS[chavePagina];
    if (!lista || !lista.length) return Promise.resolve(false);
    return carregarCSS().then(function () {
      fecharTudo();
      var atual = 0;
      var digitando = null;

      var raiz = criar('div', 'sg-dica');
      raiz.setAttribute('role', 'dialog');
      raiz.setAttribute('aria-label', 'Dica da Salus');
      var mascote = criarSalus('feliz');
      var balao = criar('div', 'sg-balao');
      var fechar = botao('sg-fechar', '×', function () { encerrar(); });
      fechar.setAttribute('aria-label', 'Fechar a dica');
      var etapa = criar('p', 'sg-etapa');
      var titulo = criar('h3');
      var texto = criar('p', 'sg-texto');
      texto.setAttribute('aria-live', 'polite');
      var rodape = criar('div', 'sg-rodape');
      var contagem = criar('span', 'sg-mini');
      var btnProx = botao('sg-btn', 'Próxima dica', function () { avancar(); });
      rodape.appendChild(contagem); rodape.appendChild(btnProx);
      balao.appendChild(fechar); balao.appendChild(etapa); balao.appendChild(titulo); balao.appendChild(texto); balao.appendChild(rodape);
      if (opcoes.automatica) {
        var desligar = botao('sg-desligar', 'Não mostrar dicas sozinhas', function () { gravar(chave(BASE_OFF), '1'); encerrar(); });
        balao.appendChild(desligar);
      }
      raiz.appendChild(mascote.el);
      raiz.appendChild(balao);

      function avancar() {
        if (digitando && !digitando.terminou) { digitando.pular(); return; }
        if (atual < lista.length - 1) ir(atual + 1); else encerrar();
      }
      function ir(i) {
        if (digitando) digitando.parar();
        atual = i;
        var d = lista[i];
        etapa.textContent = 'Dica da Salus';
        titulo.textContent = d.t;
        contagem.textContent = (i + 1) + ' de ' + lista.length;
        btnProx.textContent = i === lista.length - 1 ? 'Entendi!' : 'Próxima dica';
        mascote.humor(d.humor || 'feliz');
        mascote.acessorio(d.acess);
        mascote.mover(i === 0 ? 'acena' : 'balanca');
        destacar(d.alvo);
        var ctl = { terminou: false };
        var t = digitar(texto, d.x, mascote, function () { ctl.terminou = true; });
        ctl.pular = t.pular;
        ctl.parar = t.parar;
        digitando = ctl;
        if (reduzMovimento()) ctl.terminou = true;
      }
      function encerrar() {
        if (digitando) digitando.parar();
        limparAlvo();
        document.removeEventListener('keydown', tecla, true);
        sairAnimado(raiz);
        document.body.classList.remove('sg-aberto');
        dicaAberta = null;
        marcarDica(chavePagina);
      }
      function tecla(e) { if (e.key === 'Escape') encerrar(); }
      document.addEventListener('keydown', tecla, true);
      document.body.appendChild(raiz);
      document.body.classList.add('sg-aberto');
      dicaAberta = { fechar: encerrar };
      ir(0);
      return true;
    });
  }

  function fecharTudo() {
    if (tourAberto) tourAberto.fechar();
    if (dicaAberta) dicaAberta.fechar();
  }

  /* ---------- aviso final: onde rever o tutorial ---------- */
  function realcarCartao() {
    var c = document.getElementById('salus-card');
    if (!c) return false;
    try { c.scrollIntoView({ behavior: reduzMovimento() ? 'auto' : 'smooth', block: 'center' }); } catch (_) { /* navegador antigo */ }
    c.classList.add('sg-alvo');
    setTimeout(function () { c.classList.remove('sg-alvo'); }, 4200);
    return true;
  }

  function mostrarAviso() {
    gravar(chave(BASE_AVISO), '');
    return carregarCSS().then(function () {
      fecharTudo();
      var raiz = criar('div', 'sg-dica sg-aviso');
      raiz.setAttribute('role', 'dialog');
      raiz.setAttribute('aria-label', 'Aviso da Salus');
      var mascote = criarSalus('orgulhoso');
      mascote.acessorio('estrelas');
      mascote.mover('pula');
      var balao = criar('div', 'sg-balao');
      var fechar = botao('sg-fechar', '×', function () { encerrar(); });
      fechar.setAttribute('aria-label', 'Fechar o aviso');
      var etapa = criar('p', 'sg-etapa', 'Tutorial concluído');
      var titulo = criar('h3', null, 'Você pode rever quando quiser');
      var texto = criar('p', 'sg-texto');
      texto.setAttribute('aria-live', 'polite');
      var rodape = criar('div', 'sg-rodape');
      var noPerfil = pagina() === '/perfil';
      var btnIr = botao('sg-btn', noPerfil ? 'Mostrar onde fica' : 'Abrir configurações', function () {
        encerrar();
        if (noPerfil) realcarCartao(); else location.href = '/perfil#tutorial';
      });
      var btnOk = botao('sg-btn sg-btn--sec', 'Entendi', function () { encerrar(); });
      rodape.appendChild(btnOk); rodape.appendChild(btnIr);
      balao.appendChild(fechar); balao.appendChild(etapa); balao.appendChild(titulo); balao.appendChild(texto); balao.appendChild(rodape);
      raiz.appendChild(mascote.el); raiz.appendChild(balao);
      var digitando = digitar(texto, 'Quando quiser assistir de novo, é só abrir o Perfil e procurar o cartão "Tutorial da Salus". Eu também fico por aqui, no botão de ajuda do canto da tela.', mascote, null);
      function encerrar() {
        digitando.parar();
        document.removeEventListener('keydown', tecla, true);
        raiz.remove();
        document.body.classList.remove('sg-aberto');
        dicaAberta = null;
      }
      function tecla(e) { if (e.key === 'Escape') encerrar(); }
      document.addEventListener('keydown', tecla, true);
      document.body.appendChild(raiz);
      document.body.classList.add('sg-aberto');
      dicaAberta = { fechar: encerrar };
      return true;
    });
  }

  /* ---------- botão de ajuda ---------- */
  var dicaNova = false;
  function marcarBotaoAjuda() {
    var fab = document.querySelector('.sg-fab');
    if (!fab) return;
    fab.classList.toggle('sg-fab--nova', dicaNova);
    fab.setAttribute('aria-label', dicaNova ? 'Ajuda da Salus: há uma dica desta área' : 'Ajuda da Salus');
  }
  function montarBotaoAjuda() {
    var chave = pagina();
    var temDicas = !!DICAS[chave];
    var naLanding = chave === '/';
    if (!temDicas && !naLanding) return;
    carregarCSS().then(function () {
      var fab = criar('button', 'sg-fab');
      fab.type = 'button';
      fab.setAttribute('aria-label', 'Ajuda da Salus');
      fab.setAttribute('aria-haspopup', 'true');
      fab.title = 'Ajuda da Salus';
      var menu = null;
      function fecharMenu() { if (menu) { menu.remove(); menu = null; fab.setAttribute('aria-expanded', 'false'); } }
      fab.addEventListener('click', function () {
        if (menu) return fecharMenu();
        if (dicaNova) { dicaNova = false; marcarBotaoAjuda(); abrirDicas(chave); return; }
        menu = criar('div', 'sg-menu');
        menu.setAttribute('role', 'menu');
        if (temDicas) {
          var b1 = botao('', '', function () { fecharMenu(); abrirDicas(chave); });
          b1.setAttribute('role', 'menuitem');
          b1.innerHTML = '<i class="bx bx-bulb"></i>';
          b1.appendChild(document.createTextNode('Dicas desta área'));
          menu.appendChild(b1);
        }
        var b2 = botao('', '', function () { fecharMenu(); abrirTour(); });
        b2.setAttribute('role', 'menuitem');
        b2.innerHTML = '<i class="bx bx-play-circle"></i>';
        b2.appendChild(document.createTextNode('Tutorial completo'));
        menu.appendChild(b2);
        document.body.appendChild(menu);
        fab.setAttribute('aria-expanded', 'true');
        var primeiro = menu.querySelector('button');
        if (primeiro) primeiro.focus({ preventScroll: true });
      });
      document.addEventListener('click', function (e) { if (menu && !menu.contains(e.target) && e.target !== fab) fecharMenu(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu) { fecharMenu(); fab.focus(); } });
      document.body.appendChild(fab);
      marcarBotaoAjuda();
    });
  }

  /* ---------- partida automática ---------- */
  function iniciar() {
    // botões "Ver como funciona" da página (data-salus-tour)
    document.querySelectorAll('[data-salus-tour]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); abrirTour(); });
    });
    montarBotaoAjuda();

    var rota = pagina();
    var btnDicas = document.getElementById('salusDicas'); // cartão "Tutorial da Salus" do Perfil
    if (btnDicas) {
      btnDicas.addEventListener('click', function () {
        window.NLSalus.reiniciarDicas();
        var msg = document.getElementById('salusMsg');
        if (msg) msg.textContent = 'Pronto! O botão de ajuda volta a avisar quando houver dica em cada área.';
      });
    }
    if (location.search.indexOf('tutorial') !== -1) { abrirTour(); return; }
    if (!logado()) return; // visitante só vê o tutorial se pedir (botão "Ver como funciona")

    if (rota === '/perfil' && location.hash === '#tutorial') setTimeout(realcarCartao, 700);
    // aviso final pendente (a pessoa saiu do tutorial para outra página)
    if (ler(chave(BASE_AVISO))) {
      setTimeout(function () { if (!tourAberto && !dicaAberta) mostrarAviso(); }, 900);
      return;
    }
    // 1º acesso da conta: vai direto para o tutorial, uma única vez
    if (!ler(chave(BASE_TOUR))) {
      setTimeout(function () {
        if (tourAberto || dicaAberta || document.querySelector('dialog[open]')) return;
        // dentro do app e sem dados no perfil: perguntas (comeco.js); senão, o tour de sempre
        if (window.NLComeco) { marcarTour(); window.NLComeco.primeiroAcesso(function () { abrirTour({ primeira: true }); }); }
        else abrirTour({ primeira: true });
      }, 900);
      return;
    }
    if (ler(chave(BASE_OFF))) return;
    // Dica ainda não vista: não abre sozinha (cobria a tela); o botão de ajuda ganha um aviso.
    if (DICAS[rota] && !dicasVistas()[rota]) { dicaNova = true; marcarBotaoAjuda(); }
  }

  window.NLSalus = {
    tour: abrirTour,
    dicas: function () { return abrirDicas(pagina()); },
    /** Faz as dicas por área voltarem a aparecer (cartão "Tutorial da Salus" do Perfil). */
    reiniciarDicas: function () { gravar(chave(BASE_DICAS), '{}'); gravar(chave(BASE_OFF), ''); },
    reiniciar: function () { gravar(chave(BASE_TOUR), ''); gravar(chave(BASE_DICAS), '{}'); gravar(chave(BASE_OFF), ''); gravar(chave(BASE_AVISO), ''); },
    _conteudo: { DICAS: DICAS, passosTour: passosTour, HUMORES: HUMORES, ACESSORIOS: ACESSORIOS },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
