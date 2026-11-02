/*
 * Card "Treino de hoje" na home: calorias gastas nos treinos registrados no WorkoutLite (mesma conta).
 * Entra logo depois do card "Seu dia"; sem login ou sem WorkoutLite, não aparece nada.
 */
(function () {
  'use strict';

  var token = null;
  try { token = localStorage.getItem('token'); } catch (_) { /* sem storage */ }
  if (!token) return;

  var estilo = document.createElement('link');
  estilo.rel = 'stylesheet';
  estilo.href = '/css/treino-hoje.css';
  document.head.appendChild(estilo);

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  var fmt = function (n) { return Math.round(n).toLocaleString('pt-BR'); };

  fetch('/api/treino/hoje', { headers: { Authorization: 'Bearer ' + token } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.disponivel || (!d.sessoes && !d.url)) return;

      var card = el('div', 'card treino-hoje-card');
      var titulo = el('div', 'card-title', 'Treino de hoje');
      var origem = el('span', 'treino-hoje-origem', 'WorkoutLite');
      titulo.appendChild(origem);
      card.appendChild(titulo);

      if (d.sessoes) {
        var numeros = el('div', 'treino-hoje-numeros');
        numeros.appendChild(el('strong', null, fmt(d.kcal)));
        numeros.appendChild(el('span', null, 'kcal gastas em ' + d.minutos + ' min'));
        card.appendChild(numeros);
        card.appendChild(el('p', 'treino-hoje-texto',
          'Desse total, cerca de ' + fmt(d.kcal_liquida) + ' kcal são gasto extra do exercício (acima do repouso). '
          + 'Em dia de treino, priorize proteína e um carboidrato no pós-treino.'));
      } else {
        card.appendChild(el('p', 'treino-hoje-texto', 'Nenhum treino registrado hoje. Treinou? Registre no WorkoutLite para ver o gasto aqui.'));
      }
      if (d.url) {
        var link = el('a', 'treino-hoje-acao', d.sessoes ? 'Abrir WorkoutLite' : 'Registrar treino');
        link.href = d.url + (d.sessoes ? '/inicio' : '/treinar');
        link.target = '_blank';
        link.rel = 'noopener';
        card.appendChild(link);
      }

      var diaHome = document.getElementById('diaHome');
      if (diaHome && diaHome.parentNode) diaHome.parentNode.insertBefore(card, diaHome.nextSibling);
    })
    .catch(function () { /* sem o card, a home segue igual */ });
})();
