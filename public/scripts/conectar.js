/*
 * "Entrar com NutritionLite" — tela de autorização para apps parceiros (WorkoutLite).
 * /conectar?app=workoutlite&state=…  → confirma a conta → POST /api/sso/autorizar → volta ao app.
 */
(function () {
  'use strict';

  var parametros = new URLSearchParams(window.location.search);
  var app = parametros.get('app') || '';
  var state = parametros.get('state') || '';
  var infoApp = null;

  function $(id) { return document.getElementById(id); }

  function mostrar(id) {
    ['carregando', 'erro', 'entrar', 'autorizar'].forEach(function (s) { $(s).hidden = s !== id; });
  }

  function erro(texto) {
    $('erroTexto').textContent = texto;
    mostrar('erro');
  }

  function lerToken() {
    try { return localStorage.getItem('token') || sessionStorage.getItem('token'); } catch (_) { return null; }
  }

  function guardarToken(token) {
    try { localStorage.setItem('token', token); } catch (_) { /* sem storage: vale só nesta página */ }
  }

  function esquecerToken() {
    try { localStorage.removeItem('token'); sessionStorage.removeItem('token'); } catch (_) { /* nada */ }
  }

  async function json(resposta) {
    try { return await resposta.json(); } catch (_) { return {}; }
  }

  async function verificarSessao() {
    var token = lerToken();
    if (!token) return mostrar('entrar');
    var r = await fetch('/api/usuarios/dashboard', { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401) { esquecerToken(); return mostrar('entrar'); }
    if (!r.ok) return erro('Não conseguimos carregar sua conta agora. Tente de novo em instantes.');
    var conta = await json(r);
    var nome = String(conta.nome || '').trim() || 'você';
    $('nomeUsuario').textContent = nome;
    $('emailUsuario').textContent = conta.email || '';
    $('primeiroNome').textContent = nome.split(/\s+/)[0];
    $('avatar').textContent = nome.charAt(0).toUpperCase();
    mostrar('autorizar');
  }

  async function entrar(evento) {
    evento.preventDefault();
    var msg = $('msgEntrar');
    var botao = evento.target.querySelector('button[type="submit"]');
    msg.textContent = '';
    botao.disabled = true;
    try {
      var r = await fetch('/api/usuarios/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: $('email').value, senha: $('senha').value }),
      });
      var dados = await json(r);
      if (!r.ok) {
        msg.textContent = dados.mensagem || dados.message || 'Não foi possível entrar.';
        return;
      }
      guardarToken(dados.token);
      $('senha').value = '';
      await verificarSessao();
    } catch (_) {
      msg.textContent = 'Sem conexão. Tente de novo.';
    } finally {
      botao.disabled = false;
    }
  }

  async function permitir() {
    var botao = $('btnPermitir');
    var msg = $('msgAutorizar');
    msg.textContent = '';
    botao.disabled = true;
    try {
      var r = await fetch('/api/sso/autorizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + lerToken() },
        body: JSON.stringify({ app: app, state: state }),
      });
      var dados = await json(r);
      if (r.status === 401) { esquecerToken(); botao.disabled = false; return mostrar('entrar'); }
      if (!r.ok || !dados.redirect) {
        msg.textContent = dados.mensagem || 'Não foi possível autorizar agora.';
        botao.disabled = false;
        return;
      }
      window.location.replace(dados.redirect);
    } catch (_) {
      msg.textContent = 'Sem conexão. Tente de novo.';
      botao.disabled = false;
    }
  }

  async function iniciar() {
    if (!app || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
      return erro('Link incompleto. Volte ao aplicativo e toque em "Entrar com NutritionLite" de novo.');
    }
    try {
      var r = await fetch('/api/sso/apps/' + encodeURIComponent(app));
      var dados = await json(r);
      if (!r.ok) return erro(dados.mensagem || 'Aplicativo desconhecido.');
      infoApp = dados;
    } catch (_) {
      return erro('Sem conexão. Tente de novo.');
    }

    Array.prototype.forEach.call(document.querySelectorAll('.nome-app'), function (el) { el.textContent = infoApp.nome; });
    $('btnCancelar').href = infoApp.origem + '/login';
    $('formEntrar').addEventListener('submit', entrar);
    $('btnPermitir').addEventListener('click', permitir);
    $('btnOutraConta').addEventListener('click', function () { esquecerToken(); mostrar('entrar'); });

    try { await verificarSessao(); } catch (_) { erro('Sem conexão. Tente de novo.'); }
  }

  iniciar();
})();
