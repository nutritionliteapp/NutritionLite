/*
 * Resposta ao toque, no estilo das apps da Apple: o controle afunda um pouco quando você pressiona
 * e volta com uma mola ao soltar. Vale para botões, links-botão, abas, ícones e linhas clicáveis,
 * inclusive os criados depois (um só ouvinte no documento).
 *
 *  - Usa a propriedade `scale` via Web Animations (não mexe em `transform` nem nas transições do CSS da página).
 *  - Teclado: Enter e Espaço dão um pulso curto no botão focado.
 *  - prefers-reduced-motion: não anima nada.
 *  - Troca de tema: marca <html> por um instante para as cores passarem suaves (movimento.css).
 */
(function () {
  'use strict';

  if (window.NLMovimento) return;

  var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  function semMovimento() { return !!(reduz && reduz.matches); }
  if (typeof Element === 'undefined' || !Element.prototype.animate) return;

  // Mola de verdade (linear()) onde o navegador sabe; senão, uma curva com leve "passada" do ponto
  var SUPORTA_LINEAR = !!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'));
  var MOLA = SUPORTA_LINEAR
    ? 'linear(0, 0.055, 0.188, 0.357, 0.532, 0.692, 0.826, 0.93, 1.004, 1.051, 1.075, 1.083, 1.08, 1.07, 1.056, 1.041, 1.027, 1.016, 1.007, 1, 0.996, 0.994, 0.993, 0.993, 0.994, 0.995, 1)'
    : 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  var DURACAO_MOLA = 620;
  var ESCALA = 0.96;

  // O que reage ao toque. Itens com resposta própria no CSS (chip, menu, barra do celular) ficam de fora.
  var ALVOS = [
    'button', 'a.btn', '.btn', '[role="button"]', '[role="tab"]', 'summary',
    '.contact-icon', '.social-icons a', '.ferr', 'label.btn', 'input[type="submit"]', 'input[type="button"]'
  ].join(',');
  var JA_TEM_RESPOSTA = '.chip, .nl-mais-btn, .menu a, .nl-menu a, [data-sem-pressao]';

  var ativos = new Map(); // elemento -> animação de pressão em curso

  function alvoDe(e) {
    var el = e.target && e.target.closest ? e.target.closest(ALVOS) : null;
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return null;
    if (el.matches(JA_TEM_RESPOSTA)) return null;
    return el;
  }

  function escalaAtual(el) {
    var v = parseFloat(getComputedStyle(el).scale);
    return isFinite(v) && v > 0 ? v : 1;
  }

  function apertar(el, escala) {
    if (ativos.has(el)) return;
    var a = el.animate([{ scale: '1' }, { scale: String(escala || ESCALA) }], {
      duration: 120,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
      fill: 'forwards',
    });
    ativos.set(el, a);
  }

  function soltar(el) {
    var a = ativos.get(el);
    if (!a) return;
    ativos.delete(el);
    var de = escalaAtual(el);
    a.cancel();
    el.animate([{ scale: String(de) }, { scale: '1' }], { duration: DURACAO_MOLA, easing: MOLA });
  }

  function soltarTodos() {
    ativos.forEach(function (_a, el) { soltar(el); });
  }

  // Ponteiro (mouse, toque e caneta)
  document.addEventListener('pointerdown', function (e) {
    if (semMovimento()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var el = alvoDe(e);
    if (el) apertar(el, el.classList.contains('ferr') ? 0.985 : ESCALA);
  }, { passive: true });

  ['pointerup', 'pointercancel', 'dragstart'].forEach(function (nome) {
    document.addEventListener(nome, soltarTodos, { passive: true });
  });
  window.addEventListener('blur', soltarTodos);

  // Arrastar para fora do botão solta também (como no iOS)
  document.addEventListener('pointerout', function (e) {
    var el = e.target && e.target.closest ? e.target.closest(ALVOS) : null;
    if (el && ativos.has(el) && !(e.relatedTarget && el.contains(e.relatedTarget))) soltar(el);
  }, { passive: true });

  // Teclado: um pulso curto
  document.addEventListener('keydown', function (e) {
    if (semMovimento() || e.repeat) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = alvoDe(e);
    if (!el || el.tagName === 'A' && e.key === ' ') return;
    el.animate([{ scale: '1' }, { scale: String(ESCALA) }, { scale: '1' }], { duration: DURACAO_MOLA * 0.7, easing: MOLA });
  });

  // Troca de tema suave
  var raiz = document.documentElement;
  var timerTema = null;
  new MutationObserver(function () {
    if (semMovimento()) return;
    raiz.classList.add('nl-trocando-tema');
    clearTimeout(timerTema);
    timerTema = setTimeout(function () { raiz.classList.remove('nl-trocando-tema'); }, 480);
  }).observe(raiz, { attributes: true, attributeFilter: ['data-theme'] });

  /**
   * Para painéis criados por script: tira o elemento com a animação de saída (classe .sg-saindo em movimento.css).
   * Sem animação (ou com reduzir movimento) remove na hora.
   */
  window.NLMovimento = {
    remover: function (el, depois) {
      if (!el) return;
      var fim = function () { if (el.parentNode) el.parentNode.removeChild(el); if (depois) depois(); };
      if (semMovimento()) { fim(); return; }
      el.classList.add('sg-saindo');
      setTimeout(fim, 230);
    },
  };
})();
