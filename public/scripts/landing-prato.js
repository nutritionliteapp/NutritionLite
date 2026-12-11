/*
 * "Monte seu prato": demonstração da landing. As contas são feitas aqui, no navegador, com valores por 100 g
 * da Tabela TACO (a mesma base do app). A meta é só um exemplo; no app ela sai do perfil de quem usa.
 */
(function () {
  'use strict';

  var raiz = document.getElementById('prato');
  if (!raiz) return;

  var CIRC = 2 * Math.PI * 58;
  var META = {
    kcal: Number(raiz.getAttribute('data-meta-kcal')) || 2200,
    prot: Number(raiz.getAttribute('data-meta-prot')) || 120,
    carb: Number(raiz.getAttribute('data-meta-carb')) || 260,
    gord: Number(raiz.getAttribute('data-meta-gord')) || 70,
  };

  // k = kcal, p = proteína, c = carboidratos, l = gorduras (por 100 g, Tabela TACO); g = porção em gramas
  var ALIMENTOS = [
    { id: 'arroz', nome: 'Arroz cozido', g: 150, k: 128, p: 2.5, c: 28.1, l: 0.2, on: true },
    { id: 'feijao', nome: 'Feijão carioca', g: 100, k: 76, p: 4.8, c: 13.6, l: 0.5, on: true },
    { id: 'frango', nome: 'Peito de frango grelhado', g: 120, k: 159, p: 32, c: 0, l: 2.5, on: true },
    { id: 'ovo', nome: 'Ovo cozido', g: 50, k: 146, p: 13.3, c: 0.6, l: 9.5 },
    { id: 'banana', nome: 'Banana prata', g: 90, k: 98, p: 1.3, c: 26, l: 0.1 },
    { id: 'batata', nome: 'Batata-doce cozida', g: 150, k: 77, p: 0.6, c: 18.4, l: 0.1 },
    { id: 'aveia', nome: 'Aveia em flocos', g: 30, k: 394, p: 13.9, c: 66.6, l: 8.5 },
    { id: 'iogurte', nome: 'Iogurte natural', g: 170, k: 51, p: 4.1, c: 1.9, l: 3 },
    { id: 'alface', nome: 'Alface crespa', g: 50, k: 11, p: 1.3, c: 1.7, l: 0.2 },
    { id: 'tomate', nome: 'Tomate', g: 80, k: 15, p: 1.1, c: 3.1, l: 0.2 },
    { id: 'abacate', nome: 'Abacate', g: 60, k: 96, p: 1.2, c: 6, l: 8.4 },
    { id: 'queijo', nome: 'Queijo minas frescal', g: 40, k: 264, p: 17.4, c: 3.2, l: 20.2 },
  ];

  var semMovimento = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fmt = function (n) { return Math.round(n).toLocaleString('pt-BR'); };
  var fmt1 = function (n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); };
  var el = function (tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };

  var porcao = function (a, chave) { return (a[chave] * a.g) / 100; };

  /* ---------- Itens ---------- */
  var lista = document.getElementById('pratoItens');
  ALIMENTOS.forEach(function (a) {
    var li = el('li');
    var b = el('button', 'chip');
    b.type = 'button';
    b.setAttribute('aria-pressed', a.on ? 'true' : 'false');
    b.appendChild(el('strong', '', a.nome));
    b.appendChild(el('small', '', a.g + ' g · ' + fmt(porcao(a, 'k')) + ' kcal'));
    b.addEventListener('click', function () {
      a.on = !a.on;
      b.setAttribute('aria-pressed', a.on ? 'true' : 'false');
      atualizar();
    });
    li.appendChild(b);
    lista.appendChild(li);
  });

  /* ---------- Macros ---------- */
  var MACROS = [
    { chave: 'p', meta: META.prot, nome: 'Proteína', cor: 'var(--nl-field-mint)' },
    { chave: 'c', meta: META.carb, nome: 'Carboidratos', cor: 'var(--nl-lemon)' },
    { chave: 'l', meta: META.gord, nome: 'Gorduras', cor: 'var(--nl-on-forest)' },
  ];
  var listaMacros = document.getElementById('pratoMacros');
  MACROS.forEach(function (m) {
    var li = el('li');
    li.appendChild(el('span', 'macro-nome', m.nome));
    m.valor = el('span', 'macro-val', '');
    li.appendChild(m.valor);
    var barra = el('div', 'barra');
    m.barra = el('i');
    m.barra.style.setProperty('--cor', m.cor);
    barra.appendChild(m.barra);
    li.appendChild(barra);
    listaMacros.appendChild(li);
  });

  /* ---------- Cálculo e desenho ---------- */
  var kcalEl = document.getElementById('pratoKcal');
  var anel = document.getElementById('pratoAnel');
  var dica = document.getElementById('pratoDica');
  document.getElementById('pratoMeta').textContent = fmt(META.kcal);

  var kcalMostrada = 0;
  var quadro = null;

  function animarKcal(para) {
    if (quadro) cancelAnimationFrame(quadro);
    if (semMovimento) { kcalMostrada = para; kcalEl.textContent = fmt(para); return; }
    var de = kcalMostrada;
    var inicio = null;
    var passo = function (agora) {
      if (inicio === null) inicio = agora;
      var t = Math.min((agora - inicio) / 450, 1);
      var suave = 1 - Math.pow(1 - t, 3);
      kcalMostrada = de + (para - de) * suave;
      kcalEl.textContent = fmt(kcalMostrada);
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
  }

  function atualizar() {
    var t = { k: 0, p: 0, c: 0, l: 0 };
    ALIMENTOS.forEach(function (a) {
      if (!a.on) return;
      t.k += porcao(a, 'k');
      t.p += porcao(a, 'p');
      t.c += porcao(a, 'c');
      t.l += porcao(a, 'l');
    });

    animarKcal(t.k);
    var pct = Math.min(t.k / META.kcal, 1);
    // style e não setAttribute: o CSS do anel define o stroke-dasharray inicial e a transição
    anel.style.strokeDasharray = (pct * CIRC).toFixed(1) + ' ' + CIRC.toFixed(1);

    MACROS.forEach(function (m) {
      var v = t[m.chave];
      m.valor.textContent = fmt1(v) + ' / ' + fmt(m.meta) + ' g';
      m.barra.style.width = Math.min(100, (v / m.meta) * 100) + '%';
    });

    if (t.k === 0) {
      dica.textContent = 'Escolha o que você comeu hoje.';
    } else if (t.k > META.kcal * 1.1) {
      dica.textContent = 'Passou da meta de exemplo. No app, a meta sai do seu perfil.';
    } else if (t.p < META.prot * 0.5) {
      dica.textContent = 'Falta proteína. Ovo, frango e iogurte ajudam.';
    } else if (t.k >= META.kcal * 0.9) {
      dica.textContent = 'Quase na meta de calorias.';
    } else {
      dica.textContent = 'Faltam ' + fmt(META.kcal - t.k) + ' kcal para a meta de exemplo.';
    }
  }

  atualizar();
})();
