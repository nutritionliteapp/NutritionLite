/*
 * Telas de entrar e criar conta: o que mostrar enquanto a pessoa espera.
 * - O banco pausa quando ninguém usa e leva perto de um minuto para acordar: começamos a acordá-lo cedo
 *   e, se ainda assim demorar, avisamos (sem aviso, parece travado).
 * - O servidor só manda um e-mail de confirmação por minuto: o botão de reenviar precisa esperar junto.
 */
(function () {
  'use strict';

  var DEMORA_MS = 6000;
  var TEXTO_DEMORA = 'O servidor está acordando. Isso pode levar até um minuto; não feche a página.';

  /** Depois de alguns segundos sem resposta, escreve o aviso. Devolve a função que cancela. */
  function avisarDemora(elemento) {
    var relogio = setTimeout(function () {
      elemento.textContent = TEXTO_DEMORA;
      elemento.className = 'mensagem';
    }, DEMORA_MS);
    return function () { clearTimeout(relogio); };
  }

  /** Trava o botão, conta os segundos nele e depois devolve o rótulo original. */
  function contarReenvio(botao, segundos) {
    var rotulo = botao.textContent;
    var restante = segundos;
    botao.disabled = true;
    botao.textContent = 'Reenviar em ' + restante + 's';
    var relogio = setInterval(function () {
      restante -= 1;
      if (restante <= 0) {
        clearInterval(relogio);
        botao.disabled = false;
        botao.textContent = rotulo;
      } else {
        botao.textContent = 'Reenviar em ' + restante + 's';
      }
    }, 1000);
  }

  var acordando = false;

  /** No primeiro toque no formulário, acorda o banco: ele vai subindo enquanto a pessoa digita. */
  function acordarAoFocar(formulario, buscar) {
    formulario.addEventListener('focusin', function () {
      if (acordando) return;
      acordando = true;
      var chamar = buscar || function (url) { return window.fetch(url); };
      chamar('/api/teste/conexao').catch(function () { /* o login avisa se o banco não responder */ });
    });
  }

  window.NLEspera = { avisarDemora: avisarDemora, contarReenvio: contarReenvio, acordarAoFocar: acordarAoFocar };
})();
