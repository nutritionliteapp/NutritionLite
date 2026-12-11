// Calculadora pública: manda os dados ao servidor (nada é guardado) e mostra a estimativa.
(function () {
  'use strict';
  var form = document.getElementById('calcForm');
  var saida = document.getElementById('calcResultado');
  if (!form || !saida) return;

  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var dados = {};
    new FormData(form).forEach(function (v, k) { dados[k] = v; });
    fetch('/api/publico/calculadora', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) })
      .then(function (r) {
        return r.json().then(function (j) { if (!r.ok) throw new Error(j.mensagem); return j; });
      })
      .then(function (m) {
        var lista = criar('dl', 'pub-numeros');
        [['Calorias por dia', m.kcal, 'kcal'], ['Proteína', m.proteina_g, 'g'], ['Carboidrato', m.carboidratos_g, 'g'], ['Gordura', m.gordura_g, 'g']].forEach(function (l) {
          var caixa = criar('div');
          caixa.appendChild(criar('dt', '', l[0]));
          caixa.appendChild(criar('dd', '', l[1].toLocaleString('pt-BR') + ' ' + l[2]));
          lista.appendChild(caixa);
        });
        var link = criar('a', 'pub-botao', 'Acompanhar no diário');
        link.href = '/login#cadastro';
        saida.replaceChildren(criar('h2', '', 'Sua estimativa'), lista, link);
        saida.hidden = false;
        saida.scrollIntoView({ block: 'nearest' });
      })
      .catch(function (erro) {
        saida.replaceChildren(criar('p', '', erro.message || 'Não foi possível calcular agora.'));
        saida.hidden = false;
      });
  });
})();
