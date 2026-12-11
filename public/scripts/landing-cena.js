/*
 * Seção "Três toques": ao rolar, o passo que está no meio da tela fica em destaque e o celular troca de tela.
 * Sem JavaScript (ou sem IntersectionObserver) a página mostra os três passos com a primeira tela.
 */
(function () {
  'use strict';

  var passos = Array.prototype.slice.call(document.querySelectorAll('.cena-passo'));
  var telas = Array.prototype.slice.call(document.querySelectorAll('.celular .tela'));
  if (!passos.length || !telas.length || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('cena-js');

  function ativar(n) {
    passos.forEach(function (p) { p.classList.toggle('cena-passo--ativo', p.getAttribute('data-passo') === n); });
    telas.forEach(function (t) { t.classList.toggle('tela--ativa', t.getAttribute('data-passo') === n); });
  }

  var observador = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      if (e.isIntersecting) ativar(e.target.getAttribute('data-passo'));
    });
  }, { rootMargin: '-45% 0px -45% 0px' });

  passos.forEach(function (p) { observador.observe(p); });
})();
