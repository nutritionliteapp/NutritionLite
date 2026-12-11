/*
 * Refinamentos de interface, carregados depois do movimento.js:
 *  - barra de comando (Ctrl/⌘ K ou "/"), no jeito do Linear
 *  - destaque que desliza no menu lateral e números que contam (Framer)
 *  - painel em blocos que dá para arrastar, recolher e esconder (Notion)
 * Tudo fica neste aparelho; nada é enviado ao servidor. Textos entram sempre por textContent.
 */
(function () {
  'use strict';

  if (window.NLRef) return;
  window.NLRef = true;

  var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var largo = window.matchMedia && window.matchMedia('(min-width: 769px) and (hover: hover)');

  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function ler(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) || padrao; } catch (_) { return padrao; }
  }
  function gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (_) { /* sem storage: só não lembra */ }
  }
  function semAcento(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  /* ================= Barra de comando ================= */
  var COMANDOS = [
    ['Registrar refeição', 'Diário', '/diario', 'comida almoco jantar cafe anotar'],
    ['Escanear rótulo', 'Rótulos', '/rotulos', 'foto codigo de barras produto'],
    ['Perguntar à Salus', 'Assistente', '/chat', 'chat duvida ia'],
    ['Montar cardápio da semana', 'Cardápio', '/cardapio', 'orcamento compras preco'],
    ['Ver minha evolução', 'Dashboard', '/dashboard', 'peso grafico metas macros'],
    ['Procurar alimento', 'Tabela', '/taco', 'taco calorias nutrientes'],
    ['Criar ficha alimentar', 'Fichas', '/ficha', 'dieta'],
    ['Calculadora de calorias', 'Aberta', '/calculadora', 'tmb meta'],
    ['Calorias por alimento', 'Aberta', '/alimentos', 'tabela lista'],
    ['Minhas fichas', 'Fichas', '/minhas-fichas', ''],
    ['Início', 'Página', '/home', ''],
    ['Notícias', 'Página', '/noticias', ''],
    ['Meu perfil', 'Conta', '/perfil', 'dados altura idade tema lembretes'],
    ['Refazer as perguntas iniciais', 'Conta', '/home?comecar', 'objetivo meta onboarding'],
    ['Reportar problema', 'Ajuda', '/reportar', 'erro bug suporte'],
  ];

  function filtrar(texto) {
    var palavras = semAcento(texto).split(/\s+/).filter(Boolean);
    var achados = COMANDOS.filter(function (c) {
      var alvo = semAcento(c[0] + ' ' + c[1] + ' ' + c[3]);
      return palavras.every(function (p) { return alvo.indexOf(p) !== -1; });
    });
    if (palavras.length) {
      achados.push(['Procurar "' + texto.trim() + '" na tabela de alimentos', 'Enter', '/taco?q=' + encodeURIComponent(texto.trim()), '']);
    }
    return achados;
  }

  var caixa = null;
  function montarBarra() {
    caixa = criar('dialog', 'nl-cmd');
    caixa.setAttribute('aria-label', 'Ir para');
    var campo = criar('input');
    campo.type = 'text';
    campo.placeholder = 'Para onde você quer ir?';
    campo.setAttribute('role', 'combobox');
    campo.setAttribute('aria-expanded', 'true');
    campo.setAttribute('aria-controls', 'nlCmdLista');
    campo.setAttribute('autocomplete', 'off');
    var lista = criar('ul');
    lista.id = 'nlCmdLista';
    lista.setAttribute('role', 'listbox');
    caixa.appendChild(campo);
    caixa.appendChild(lista);
    document.body.appendChild(caixa);

    var itens = [];
    var marcado = 0;
    function marcar(i) {
      var nos = lista.children;
      if (!nos.length) return;
      marcado = (i + nos.length) % nos.length;
      Array.prototype.forEach.call(nos, function (n, k) { n.setAttribute('aria-selected', String(k === marcado)); });
      campo.setAttribute('aria-activedescendant', nos[marcado].id);
      nos[marcado].scrollIntoView({ block: 'nearest' });
    }
    function desenhar() {
      itens = filtrar(campo.value);
      lista.replaceChildren();
      itens.forEach(function (c, k) {
        var li = criar('li');
        li.id = 'nlCmd' + k;
        li.setAttribute('role', 'option');
        li.appendChild(criar('span', '', c[0]));
        li.appendChild(criar('span', '', c[1]));
        li.addEventListener('click', function () { location.href = c[2]; });
        li.addEventListener('pointermove', function () { marcar(k); });
        lista.appendChild(li);
      });
      marcar(0);
    }
    campo.addEventListener('input', desenhar);
    campo.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); marcar(marcado + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(marcado - 1); }
      else if (e.key === 'Enter' && itens[marcado]) { e.preventDefault(); location.href = itens[marcado][2]; }
    });
    caixa.addEventListener('click', function (e) { if (e.target === caixa) caixa.close(); });
    caixa.abrir = function () {
      if (caixa.open) return;
      campo.value = '';
      desenhar();
      caixa.showModal();
      campo.focus();
    };
  }

  function abrirBarra() {
    if (!caixa) montarBarra();
    if (caixa.showModal) caixa.abrir();
  }

  function iniciarBarra() {
    var menu = document.querySelector('.nl-sidebar, .sidebar');
    if (!menu) return; // só dentro do app
    var nav = menu.querySelector('nav, .nl-menu, .menu');
    if (nav) {
      var botao = criar('button', 'nl-cmd-abrir');
      botao.type = 'button';
      botao.appendChild(criar('span', '', 'Buscar ou ir para'));
      botao.appendChild(criar('kbd', '', /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'));
      botao.addEventListener('click', abrirBarra);
      nav.parentNode.insertBefore(botao, nav);
    }
    document.addEventListener('keydown', function (e) {
      var digitando = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); abrirBarra(); }
      else if (e.key === '/' && !digitando && !e.ctrlKey && !e.metaKey && !document.querySelector('dialog[open]')) { e.preventDefault(); abrirBarra(); }
    });
  }

  /* ================= Destaque deslizante no menu ================= */
  function iniciarRealce() {
    var lista = document.querySelector('.nl-sidebar .nl-menu, .sidebar .menu');
    if (!lista || !largo || !largo.matches) return;
    var realce = criar('li', 'nl-realce');
    realce.setAttribute('aria-hidden', 'true');
    lista.appendChild(realce);
    function ir(a) {
      if (!a || a.classList.contains('active')) { realce.style.opacity = '0'; return; }
      realce.style.width = a.offsetWidth + 'px';
      realce.style.height = a.offsetHeight + 'px';
      realce.style.transform = 'translate(' + a.offsetLeft + 'px,' + a.offsetTop + 'px)';
      realce.style.opacity = '1';
    }
    lista.addEventListener('pointerover', function (e) { var a = e.target.closest('a'); if (a) ir(a); });
    lista.addEventListener('focusin', function (e) { ir(e.target.closest('a')); });
    lista.addEventListener('pointerleave', function () { ir(null); });
    lista.addEventListener('focusout', function () { ir(null); });
  }

  /* ================= Números que contam ================= */
  function contar(el) {
    var final = el.textContent;
    var m = final.match(/\d{1,3}(\.\d{3})*(,\d+)?|\d+(,\d+)?/);
    if (!m) return false;
    var alvo = Number(m[0].replace(/\./g, '').replace(',', '.'));
    if (!isFinite(alvo) || alvo === 0) return false;
    var casas = m[0].indexOf(',') === -1 ? 0 : m[0].split(',')[1].length;
    var inicio = null;
    function quadro(agora) {
      if (inicio === null) inicio = agora;
      var p = Math.min(1, (agora - inicio) / 700);
      var v = alvo * (1 - Math.pow(1 - p, 3));
      if (p < 1) {
        el.textContent = final.replace(m[0], v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
        requestAnimationFrame(quadro);
      } else el.textContent = final;
    }
    requestAnimationFrame(quadro);
    // aba em segundo plano não roda quadros: o valor certo aparece de qualquer jeito
    setTimeout(function () { el.textContent = final; inicio = -1e9; }, 900);
    return true;
  }

  function iniciarContagem() {
    var conteudo = document.getElementById('dbConteudo');
    if (!conteudo || reduz) return;
    var rodar = function () {
      if (conteudo.hidden) return false;
      // espera o dashboard.js terminar de preencher os valores
      setTimeout(function () { Array.prototype.forEach.call(document.querySelectorAll('.db-kpi-valor'), contar); }, 30);
      return true;
    };
    if (rodar()) return;
    var obs = new MutationObserver(function () { if (rodar()) obs.disconnect(); });
    obs.observe(conteudo, { attributes: true, attributeFilter: ['hidden'] });
  }

  /* ================= Painel em blocos ================= */
  var CHAVE = 'nl-blocos';
  function iniciarBlocos() {
    var grade = document.querySelector('.db-grid');
    var acoes = document.querySelector('.header-actions');
    if (!grade || !acoes) return;
    var salvo = ler(CHAVE, {});
    var estado = { ordem: salvo.ordem || [], ocultos: salvo.ocultos || [], fechados: salvo.fechados || [] };
    var blocos = Array.prototype.filter.call(grade.children, function (n) { return n.querySelector('.card-title'); });
    var padrao = [];

    blocos.forEach(function (b) {
      var titulo = b.querySelector('.card-title');
      var nome = (titulo.firstChild && titulo.firstChild.textContent || titulo.textContent).trim();
      b.dataset.bloco = semAcento(nome).replace(/[^a-z0-9]+/g, '-');
      b.dataset.nome = nome;
      padrao.push(b.dataset.bloco);
      b.classList.add('bl');
      var barra = criar('div', 'bl-ferramentas');
      var pega = botao('⠿', 'Mover o bloco ' + nome + ' (arraste ou use as setas)');
      pega.className = 'bl-pega';
      var fecha = botao('▾', 'Recolher ou abrir ' + nome);
      var some = botao('×', 'Esconder ' + nome);
      barra.appendChild(pega); barra.appendChild(fecha); barra.appendChild(some);
      b.appendChild(barra);

      fecha.addEventListener('click', function () { alternar(estado.fechados, b.dataset.bloco); aplicar(); });
      some.addEventListener('click', function () { alternar(estado.ocultos, b.dataset.bloco); aplicar(); });
      pega.addEventListener('keydown', function (e) {
        var passo = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
        if (!passo) return;
        e.preventDefault();
        var vizinho = passo < 0 ? b.previousElementSibling : b.nextElementSibling;
        // pula blocos que o painel nem mostra (sem dados): a seta não deve parar neles
        while (vizinho && semDados(vizinho)) vizinho = passo < 0 ? vizinho.previousElementSibling : vizinho.nextElementSibling;
        if (!vizinho) return;
        grade.insertBefore(b, passo < 0 ? vizinho : vizinho.nextElementSibling);
        salvarOrdem();
        pega.focus();
      });
      // o bloco só vira "arrastável" enquanto a pessoa segura a alça (não atrapalha selecionar texto)
      pega.addEventListener('pointerdown', function () { b.draggable = true; });
      pega.addEventListener('pointerup', function () { b.draggable = false; });
      b.addEventListener('dragstart', function (e) { b.classList.add('bl-arrastando'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.dataset.bloco); });
      b.addEventListener('dragend', function () { b.draggable = false; b.classList.remove('bl-arrastando'); });
      b.addEventListener('dragover', function (e) { e.preventDefault(); b.classList.add('bl-alvo'); });
      b.addEventListener('dragleave', function () { b.classList.remove('bl-alvo'); });
      b.addEventListener('drop', function (e) {
        e.preventDefault();
        b.classList.remove('bl-alvo');
        var origem = grade.querySelector('[data-bloco="' + e.dataTransfer.getData('text/plain').replace(/[^a-z0-9-]/g, '') + '"]');
        if (!origem || origem === b) return;
        var depois = origem.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
        grade.insertBefore(origem, depois ? b.nextElementSibling : b);
        salvarOrdem();
      });
    });

    function botao(texto, rotulo) {
      var b = criar('button', '', texto);
      b.type = 'button';
      b.setAttribute('aria-label', rotulo);
      b.title = rotulo;
      return b;
    }
    /* "Sem dados": o painel escondeu o bloco por conta própria (não foi a pessoa que o escondeu) */
    function semDados(n) {
      if (n.classList.contains('bl-oculto')) return false;
      return n.hidden || window.getComputedStyle(n).display === 'none';
    }
    function alternar(lista, id) {
      var i = lista.indexOf(id);
      if (i === -1) lista.push(id); else lista.splice(i, 1);
    }
    function porOrdem(ids) {
      ids.forEach(function (id) {
        var b = grade.querySelector('[data-bloco="' + id + '"]');
        if (b) grade.appendChild(b);
      });
    }
    function salvarOrdem() {
      estado.ordem = Array.prototype.map.call(grade.querySelectorAll('[data-bloco]'), function (n) { return n.dataset.bloco; });
      gravar(CHAVE, estado);
    }

    var menu = criar('details', 'bl-menu');
    menu.appendChild(criar('summary', '', 'Blocos'));
    var painel = criar('div', 'bl-lista');
    menu.appendChild(painel);
    acoes.insertBefore(menu, acoes.firstChild);
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    // os blocos chegam depois (o painel carrega por API): refaz a lista toda vez que o menu abre
    menu.addEventListener('toggle', function () { if (menu.open) desenharMenu(); });

    function desenharMenu() {
      painel.replaceChildren(criar('p', '', 'O que aparece no painel'));
      blocos.forEach(function (b) {
        if (semDados(b)) return; // não lista o que o painel não está mostrando
        var l = criar('label');
        var c = criar('input');
        c.type = 'checkbox';
        c.checked = estado.ocultos.indexOf(b.dataset.bloco) === -1;
        c.addEventListener('change', function () { alternar(estado.ocultos, b.dataset.bloco); aplicar(); });
        l.appendChild(c);
        l.appendChild(criar('span', '', b.dataset.nome));
        painel.appendChild(l);
      });
      var volta = criar('button', '', 'Voltar ao padrão');
      volta.type = 'button';
      volta.addEventListener('click', function () {
        estado = { ordem: [], ocultos: [], fechados: [] };
        porOrdem(padrao);
        aplicar();
      });
      painel.appendChild(volta);
    }
    function aplicar() {
      blocos.forEach(function (b) {
        b.classList.toggle('bl-oculto', estado.ocultos.indexOf(b.dataset.bloco) !== -1);
        b.classList.toggle('bl-fechado', estado.fechados.indexOf(b.dataset.bloco) !== -1);
      });
      gravar(CHAVE, estado);
      desenharMenu();
    }
    porOrdem(estado.ordem);
    aplicar();
  }

  function iniciar() {
    iniciarBarra();
    iniciarRealce();
    iniciarContagem();
    iniciarBlocos();
  }
  /* Em páginas que usam sidebar.js o menu só nasce em DOMContentLoaded. Este script (defer) roda antes
     desse evento; sem esperar, a barra Ctrl+K e o destaque do menu não encontravam o menu. */
  var temMenu = function () { return !!document.querySelector('.nl-sidebar, .sidebar'); };
  if (document.readyState === 'loading' || (!temMenu() && document.readyState === 'interactive')) {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else iniciar();
})();
