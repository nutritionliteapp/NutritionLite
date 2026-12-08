/* Reportar um problema (/reportar). Tudo entra por textContent/value: nada digitado vira HTML. */
(function () {
  'use strict';

  var form = document.getElementById('formRelato');
  if (!form) return;

  var msg = document.getElementById('relatoMsg');
  var botao = document.getElementById('btnEnviar');
  var texto = document.getElementById('mensagem');
  var contador = document.getElementById('contador');
  var sessao = window.NLSession;
  var logado = !!(sessao && sessao.logado());

  // De onde a pessoa veio (só caminhos do próprio site): ajuda a achar o problema.
  var de = '';
  try {
    var parametro = new URLSearchParams(window.location.search).get('de') || '';
    if (/^\/[A-Za-z0-9\-_/]{0,80}$/.test(parametro)) de = parametro;
    else if (document.referrer) {
      var ref = new URL(document.referrer);
      if (ref.origin === window.location.origin && /^\/[A-Za-z0-9\-_/]{0,80}$/.test(ref.pathname)) de = ref.pathname;
    }
  } catch (_) { /* sem referrer: o campo fica vazio */ }

  // Logado responde pelo e-mail da conta; visitante pode informar um.
  document.getElementById(logado ? 'avisoLogado' : 'blocoEmail').hidden = false;

  texto.addEventListener('input', function () { contador.textContent = String(texto.value.length); });

  function mostrar(textoMsg, erro) {
    msg.textContent = textoMsg;
    msg.className = 'relato-msg' + (erro ? ' erro' : '');
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var tipo = (form.querySelector('input[name="tipo"]:checked') || {}).value || '';
    var mensagem = texto.value.trim();
    if (mensagem.length < 10) { mostrar('Conte um pouco mais (pelo menos 10 caracteres).', true); texto.focus(); return; }

    var corpo = { tipo: tipo, mensagem: mensagem, pagina: de, site: document.getElementById('site').value };
    if (!logado) corpo.email = document.getElementById('email').value.trim();

    var cabecalhos = { 'Content-Type': 'application/json' };
    if (logado && sessao.token()) cabecalhos.Authorization = 'Bearer ' + sessao.token();

    botao.disabled = true;
    mostrar('Enviando...', false);

    fetch('/api/relatos', { method: 'POST', headers: cabecalhos, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (r.ok) {
          form.hidden = true;
          document.getElementById('relatoOk').hidden = false;
          return;
        }
        mostrar(r.d.mensagem || r.d.message || 'Não foi possível enviar agora. Tente de novo.', true);
        botao.disabled = false;
      })
      .catch(function () {
        mostrar('Sem conexão. Confira a internet e tente de novo.', true);
        botao.disabled = false;
      });
  });
})();
