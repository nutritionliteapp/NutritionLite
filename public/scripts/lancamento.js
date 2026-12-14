/*
 * Contagem regressiva do lançamento (página inicial).
 * A data vem do servidor em data-lancamento; sem JavaScript, a faixa mostra só a data por extenso.
 */
(function () {
  'use strict';

  /** Milissegundos que faltam -> { dias, horas, minutos, segundos }, ou null quando já chegou. */
  function partes(ms) {
    if (!(ms > 0)) return null;
    var s = Math.floor(ms / 1000);
    return { dias: Math.floor(s / 86400), horas: Math.floor(s / 3600) % 24, minutos: Math.floor(s / 60) % 60, segundos: s % 60 };
  }

  window.NLLancamento = { partes: partes };

  var faixa = document.getElementById('lancamento');
  if (!faixa) return;
  var contagem = faixa.querySelector('.lanc-contagem');
  var fim = new Date(faixa.getAttribute('data-lancamento')).getTime();
  var relogio = null;

  function mostrar() {
    var p = partes(fim - Date.now());
    if (!p) {
      clearInterval(relogio);
      faixa.hidden = true; // lançou com a página aberta
      return;
    }
    Object.keys(p).forEach(function (nome) {
      var valor = String(p[nome]);
      contagem.querySelector('[data-parte="' + nome + '"]').textContent = nome === 'dias' ? valor : valor.padStart(2, '0');
    });
    contagem.hidden = false;
  }

  relogio = setInterval(mostrar, 1000);
  mostrar();
})();
