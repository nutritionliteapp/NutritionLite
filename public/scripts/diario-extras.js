/*
 * Atalhos do diário, por cima do diario.js (ponte window.NLDiario + evento "nl:diario"):
 * editar quantidade, copiar de ontem, salvar refeição, recentes e salvas na busca, água e resumo da semana.
 * Se o servidor ainda não tiver as tabelas de água e refeições salvas, essas duas partes não aparecem.
 */
(function () {
  'use strict';

  var D = window.NLDiario;
  if (!D) return;

  var ML_POR_COPO = 250;
  var temSalvas = true;
  var temAgua = true;
  var salvas = [];

  function $(id) { return document.getElementById(id); }
  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function botao(classe, texto, aoClicar) {
    var b = criar('button', classe, texto);
    b.type = 'button';
    b.addEventListener('click', aoClicar);
    return b;
  }
  function fmt(v) { return Math.round(Number(v) || 0).toLocaleString('pt-BR'); }
  function avisar(texto) {
    var a = $('avisoErro');
    if (a) { a.textContent = texto; a.hidden = !texto; }
  }
  function falhou(e) { avisar(e.message); }

  /* ---------- editar quantidade ---------- */
  function editar(li) {
    if (li.querySelector('.dx-editar')) return;
    var f = criar('form', 'dx-editar');
    var i = criar('input');
    i.type = 'number';
    i.min = '1'; i.max = '5000'; i.step = '1';
    i.inputMode = 'numeric';
    i.value = Math.round(Number(li.dataset.gramas));
    i.setAttribute('aria-label', 'Nova quantidade em gramas');
    var ok = criar('button', 'btn-add', 'Salvar');
    ok.type = 'submit';
    f.appendChild(i); f.appendChild(criar('span', '', 'g')); f.appendChild(ok);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      ok.disabled = true;
      D.api('/api/diario/' + li.dataset.id, { method: 'PUT', body: { quantidade_g: Number(i.value) } })
        .then(D.atualizar)
        .catch(function (err) { ok.disabled = false; falhou(err); });
    });
    i.addEventListener('keydown', function (e) { if (e.key === 'Escape') f.remove(); });
    li.appendChild(f);
    i.focus();
    i.select();
  }

  /* ---------- copiar de ontem / salvar refeição ---------- */
  var diaAnterior = { data: '', pedido: null };
  function itensDeAntes() {
    var data = D.somarDias(D.estado.data, -1);
    if (diaAnterior.data !== data) {
      diaAnterior.data = data;
      diaAnterior.pedido = D.api('/api/diario?data=' + data).then(function (r) { return r.itens || []; }).catch(function () { return []; });
    }
    return diaAnterior.pedido.then(function (itens) { return { data: data, itens: itens }; });
  }

  function formSalvar(card, refeicao) {
    if (card.querySelector('.dx-nome')) return;
    var f = criar('form', 'dx-nome');
    var i = criar('input');
    i.maxLength = 60;
    i.placeholder = 'Nome, ex.: meu almoço';
    i.setAttribute('aria-label', 'Nome da refeição salva');
    var ok = criar('button', 'btn-add', 'Guardar');
    ok.type = 'submit';
    f.appendChild(i); f.appendChild(ok);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!i.value.trim()) return i.focus();
      ok.disabled = true;
      D.api('/api/diario/salvas', { method: 'POST', body: { nome: i.value, data: D.estado.data, refeicao: refeicao } })
        .then(function () { f.replaceChildren(criar('span', 'dx-ok', 'Guardada. Ela aparece em "Buscar alimento".')); })
        .catch(function (err) { ok.disabled = false; falhou(err); });
    });
    card.appendChild(f);
    i.focus();
  }

  function decorar() {
    var cards = document.querySelectorAll('#refeicoes [data-refeicao]');
    Array.prototype.forEach.call(cards, function (card) {
      var refeicao = card.dataset.refeicao;
      var itens = card.querySelectorAll('li[data-id]');
      Array.prototype.forEach.call(itens, function (li) {
        var nome = li.querySelector('.item-nome');
        var b = botao('dx-lapis', '', function () { editar(li); });
        b.setAttribute('aria-label', 'Editar a quantidade de ' + (nome ? nome.textContent : 'alimento'));
        b.appendChild(criar('i', 'bx bx-pencil'));
        li.insertBefore(b, li.querySelector('.item-remover'));
      });
      if (itens.length) {
        if (temSalvas) card.appendChild(botao('dx-atalho', 'Salvar como minha refeição', function () { formSalvar(card, refeicao); }));
        return;
      }
      itensDeAntes().then(function (antes) {
        var dele = antes.itens.filter(function (x) { return x.refeicao === refeicao; });
        if (!dele.length || !card.isConnected || card.querySelector('.dx-atalho')) return;
        var kcal = dele.reduce(function (s, x) { return s + Number(x.kcal); }, 0);
        var b = botao('dx-atalho', 'Copiar do dia anterior (' + dele.length + (dele.length === 1 ? ' item, ' : ' itens, ') + fmt(kcal) + ' kcal)', function () {
          b.disabled = true;
          D.api('/api/diario/copiar', { method: 'POST', body: { de: antes.data, para: D.estado.data, refeicao: refeicao } })
            .then(D.atualizar)
            .catch(function (err) { b.disabled = false; falhou(err); });
        });
        card.appendChild(b);
      });
    });
  }

  /* ---------- recentes e salvas na busca ---------- */
  function pendente(x) {
    return {
      nome: x.nome,
      alimento_id: x.alimento_id,
      quantidade_g: x.quantidade_g,
      kcal_por_g: x.quantidade_g ? x.kcal / x.quantidade_g : 0,
      estimativa_100g: x.estimativa_100g,
      origem: 'manual',
      medidaIdx: -1,
      qtdMedida: 1,
    };
  }

  var atalhos = criar('div', 'dx-atalhos');
  var lista = $('buscaLista');
  if (lista) lista.parentNode.insertBefore(atalhos, lista);

  function desenharAtalhos(recentes) {
    atalhos.replaceChildren();
    // o diario.js limpa o campo ao abrir o modal sem disparar "input": reavalia aqui
    var campoBusca = $('buscaInput');
    atalhos.hidden = !!campoBusca && campoBusca.value.trim().length >= 2;
    if (salvas.length) {
      atalhos.appendChild(criar('h3', '', 'Minhas refeições'));
      var caixa = criar('div', 'dx-chips');
      salvas.forEach(function (s) {
        var grupo = criar('span', 'dx-salva');
        grupo.appendChild(botao('dx-chip', s.nome + ' (' + s.itens.length + ')', function () {
          s.itens.forEach(function (x) { D.adicionarPendente(pendente(x)); });
        }));
        var x = botao('dx-chip dx-apagar', '×', function () {
          if (!confirm('Apagar a refeição salva “' + s.nome + '”?')) return;
          D.api('/api/diario/salvas/' + s.id, { method: 'DELETE' }).then(function () {
            salvas = salvas.filter(function (o) { return o.id !== s.id; });
            desenharAtalhos(recentes);
          }).catch(falhou);
        });
        x.setAttribute('aria-label', 'Apagar ' + s.nome);
        grupo.appendChild(x);
        caixa.appendChild(grupo);
      });
      atalhos.appendChild(caixa);
    }
    if (recentes.length) {
      atalhos.appendChild(criar('h3', '', 'Recentes'));
      var chips = criar('div', 'dx-chips');
      recentes.forEach(function (x) {
        chips.appendChild(botao('dx-chip', x.nome + ', ' + fmt(x.quantidade_g) + ' g', function () { D.adicionarPendente(pendente(x)); }));
      });
      atalhos.appendChild(chips);
    }
  }

  function carregarAtalhos() {
    var pedirSalvas = D.api('/api/diario/salvas').then(function (r) { temSalvas = true; return Array.isArray(r) ? r : []; })
      .catch(function (e) { if (e.status === 503) temSalvas = false; return []; });
    var pedirRecentes = D.api('/api/diario/recentes').then(function (r) { return Array.isArray(r) ? r : []; }).catch(function () { return []; });
    Promise.all([pedirSalvas, pedirRecentes]).then(function (r) { salvas = r[0]; desenharAtalhos(r[1]); });
  }

  var modal = $('modal');
  if (modal) {
    new MutationObserver(function () { if (!modal.hidden) carregarAtalhos(); }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
  }
  var campo = $('buscaInput');
  if (campo) campo.addEventListener('input', function () { atalhos.hidden = campo.value.trim().length >= 2; });

  /* ---------- água ---------- */
  var agua = criar('section', 'card dx-agua');
  agua.hidden = true;
  var titulo = criar('h2', 'card-title', 'Água');
  var valor = criar('p', 'dx-agua-valor');
  valor.setAttribute('aria-live', 'polite');
  var controles = criar('div', 'dx-agua-botoes');
  var menos = botao('btn-add', 'Tirar um copo', function () { gravarAgua(copos - 1); });
  var mais = botao('btn btn-primary', 'Bebi um copo', function () { gravarAgua(copos + 1); });
  controles.appendChild(menos); controles.appendChild(mais);
  agua.appendChild(titulo); agua.appendChild(valor); agua.appendChild(controles);
  var refeicoes = $('refeicoes');
  if (refeicoes) refeicoes.parentNode.insertBefore(agua, refeicoes.nextSibling);

  var copos = 0;
  function mostrarAgua() {
    valor.textContent = copos === 0
      ? 'Nenhum copo ainda. Cada um conta ' + ML_POR_COPO + ' ml.'
      : copos + (copos === 1 ? ' copo' : ' copos') + ' de ' + ML_POR_COPO + ' ml, ' + (copos * ML_POR_COPO).toLocaleString('pt-BR') + ' ml';
    menos.disabled = copos <= 0;
    mais.disabled = copos >= 30;
  }
  function carregarAgua() {
    if (!temAgua) return;
    var data = D.estado.data;
    D.api('/api/diario/agua?data=' + data).then(function (r) {
      if (data !== D.estado.data) return;
      copos = Number(r.copos) || 0;
      mostrarAgua();
      agua.hidden = false;
    }).catch(function (e) { if (e.status === 503) temAgua = false; agua.hidden = true; });
  }
  function gravarAgua(novo) {
    if (novo < 0 || novo > 30) return;
    var antes = copos;
    copos = novo;
    mostrarAgua();
    D.api('/api/diario/agua', { method: 'PUT', body: { data: D.estado.data, copos: novo } }).catch(function (e) {
      copos = antes;
      mostrarAgua();
      falhou(e);
    });
  }

  /* ---------- resumo da semana ---------- */
  var resumo = criar('div', 'dx-semana');
  var semana = $('semanaCard');
  if (semana) semana.appendChild(resumo);

  function resumirSemana() {
    D.api('/api/diario/semana').then(function (r) {
      var com = (r.dias || []).filter(function (d) { return d.kcal > 0; });
      resumo.replaceChildren();
      if (!com.length) return;
      var media = com.reduce(function (s, d) { return s + d.kcal; }, 0) / com.length;
      var progresso = D.estado.resumo && D.estado.resumo.progresso;
      var meta = progresso ? progresso.kcal.meta : 0;
      var partes = [com.length + ' de 7 dias registrados', 'média de ' + fmt(media) + ' kcal por dia registrado'];
      if (meta) {
        var noAlvo = com.filter(function (d) { return d.kcal >= meta * 0.85 && d.kcal <= meta * 1.15; }).length;
        partes.push(noAlvo + (noAlvo === 1 ? ' dia perto da meta' : ' dias perto da meta'));
      }
      var texto = 'Minha semana no NutritionLite: ' + partes.join(', ') + '.';
      resumo.appendChild(criar('p', '', partes.join(' · ')));
      resumo.appendChild(botao('btn-add', 'Compartilhar', function () {
        if (navigator.share) navigator.share({ text: texto }).catch(function () { /* a pessoa fechou */ });
        else if (navigator.clipboard) navigator.clipboard.writeText(texto).then(function () { avisar(''); resumo.firstChild.textContent = 'Copiado. É só colar onde quiser.'; });
      }));
    }).catch(function () { resumo.replaceChildren(); });
  }

  document.addEventListener('nl:diario', function () {
    diaAnterior = { data: '', pedido: null };
    carregarAtalhos();
    decorar();
    carregarAgua();
    resumirSemana();
  });
})();
