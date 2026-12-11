/*
 * Primeiro acesso no jeito do Duolingo: uma pergunta por tela, barra de progresso e a Salus respondendo.
 * No fim, grava no perfil (as mesmas rotas da tela Perfil) e mostra a meta calculada pelo servidor.
 * Nada é inventado: se o servidor não devolver a meta, a tela só confirma que os dados foram salvos.
 */
(function () {
  'use strict';

  if (window.NLComeco) return;

  var OBJETIVOS = [
    ['perder_peso', 'Perder peso', 'Comer um pouco menos do que gasto', 'Vamos com calma e constância.'],
    ['ganhar_massa', 'Ganhar massa', 'Comer mais e treinar', 'Boa! Proteína vai ser sua aliada.'],
    ['manter_saude', 'Manter a saúde', 'Comer melhor, sem mudar o peso', 'Ótimo. Equilíbrio é um bom objetivo.'],
  ];
  var ATIVIDADES = [
    ['sedentario', 'Quase não me exercito', 'Sedentário', 'Tudo bem, a gente parte daí.'],
    ['leve', 'De 1 a 3 vezes por semana', 'Leve', 'Já é um começo e tanto.'],
    ['moderado', 'De 3 a 5 vezes por semana', 'Moderado', 'Mandou bem!'],
    ['intenso', 'De 6 a 7 vezes por semana', 'Intenso', 'Que pique! Não esqueça de descansar.'],
  ];

  function token() { try { return localStorage.getItem('token'); } catch (_) { return null; } }
  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function api(url, metodo, corpo) {
    var cab = { Authorization: 'Bearer ' + token() };
    if (corpo) cab['Content-Type'] = 'application/json';
    return fetch(url, { method: metodo || 'GET', headers: cab, body: corpo ? JSON.stringify(corpo) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.mensagem || (d.errors && d.errors[0] && d.errors[0].msg) || 'Não foi possível salvar agora.');
        return d;
      });
    });
  }

  var aberto = false;
  function abrir(perfil) {
    if (aberto || !token()) return;
    aberto = true;
    perfil = perfil || {};
    var r = {
      objetivo: perfil.objetivo || '',
      peso: perfil.peso || '', altura: perfil.altura || '', idade: perfil.idade || '',
      atividade: perfil.nivel_atividade || '', sexo: perfil.sexo || '',
    };
    var passo = 0;

    var janela = criar('dialog', 'cm');
    janela.setAttribute('aria-labelledby', 'cmTitulo');
    var topo = criar('div', 'cm-topo');
    var voltar = criar('button', '', '‹');
    voltar.type = 'button';
    voltar.setAttribute('aria-label', 'Voltar');
    var barra = criar('div', 'cm-barra');
    var preench = criar('i');
    barra.appendChild(preench);
    var sair = criar('button', '', '×');
    sair.type = 'button';
    sair.setAttribute('aria-label', 'Fechar');
    topo.appendChild(voltar); topo.appendChild(barra); topo.appendChild(sair);
    var corpo = criar('div', 'cm-corpo');
    var rodape = criar('div', 'cm-rodape');
    janela.appendChild(topo); janela.appendChild(corpo); janela.appendChild(rodape);
    document.body.appendChild(janela);

    function fechar() { janela.close(); }
    var salvou = false;
    janela.addEventListener('close', function () {
      janela.remove();
      aberto = false;
      // a Início já tinha desenhado o painel vazio: recarrega para mostrar peso, meta e objetivo novos
      if (salvou && /^\/(home|dashboard)\/?$/.test(location.pathname)) location.reload();
    });
    sair.addEventListener('click', fechar);
    voltar.addEventListener('click', function () { if (passo > 0) ir(passo - 1); });

    function fala(texto) {
      var f = criar('div', 'cm-fala');
      var img = criar('img');
      img.src = '/imgs/salus/salus.webp';
      img.alt = '';
      var h = criar('h2', '', texto);
      h.id = 'cmTitulo';
      f.appendChild(img); f.appendChild(h);
      corpo.appendChild(f);
    }
    function acao(texto, aoClicar, classe) {
      var b = criar('button', classe || 'cm-acao', texto);
      b.type = 'button';
      b.addEventListener('click', aoClicar);
      rodape.appendChild(b);
      return b;
    }
    function opcoes(lista, campo, eco, avancar) {
      var caixa = criar('div', 'cm-opcoes');
      lista.forEach(function (o) {
        var b = criar('button', 'cm-opcao', o[1]);
        b.type = 'button';
        b.appendChild(criar('small', '', o[2]));
        b.setAttribute('aria-pressed', String(r[campo] === o[0]));
        if (r[campo] === o[0]) avancar.disabled = false;
        b.addEventListener('click', function () {
          r[campo] = o[0];
          Array.prototype.forEach.call(caixa.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          eco.textContent = o[3];
          avancar.disabled = false;
        });
        caixa.appendChild(b);
      });
      corpo.appendChild(caixa);
    }

    function campoNumero(rotulo, campo, min, max, aoMudar) {
      var l = criar('label', '', rotulo);
      var i = criar('input');
      i.type = 'number';
      i.inputMode = 'decimal';
      i.step = 'any';
      i.min = min; i.max = max;
      i.value = r[campo];
      var aviso = criar('small', 'cm-faixa', '');
      aviso.setAttribute('aria-live', 'polite');
      i.addEventListener('input', function () {
        r[campo] = i.value;
        var n = Number(String(i.value).replace(',', '.'));
        // valor fora da faixa: diz qual é a faixa em vez de só travar o botão
        aviso.textContent = i.value !== '' && !(n >= min && n <= max) ? 'Use um valor entre ' + min + ' e ' + max + '.' : '';
        aoMudar();
      });
      l.appendChild(i);
      l.appendChild(aviso);
      return l;
    }
    function dentro(v, min, max) { var n = Number(String(v).replace(',', '.')); return n >= min && n <= max; }

    function salvar(botao, eco) {
      botao.disabled = true;
      eco.className = 'cm-eco';
      eco.textContent = 'Calculando...';
      api('/api/usuarios/perfil')
        .then(function (atual) {
          return api('/api/usuarios/perfil', 'PUT', {
            nome: atual.nome, peso: r.peso, altura: r.altura, idade: r.idade, sexo: r.sexo, nivel_atividade: r.atividade,
          });
        })
        .then(function () { return api('/api/ficha/objetivo', 'PUT', { objetivo: r.objetivo }); })
        .then(function () { return api('/api/diario').catch(function () { return {}; }); })
        .then(function (dia) { salvou = true; ir(4, dia && dia.metas && dia.metas.kcal); })
        .catch(function (err) {
          botao.disabled = false;
          eco.className = 'cm-eco cm-erro';
          eco.textContent = err.message + ' Suas respostas continuam aqui: tente de novo.';
        });
    }

    function ir(n, meta) {
      passo = n;
      corpo.replaceChildren();
      rodape.replaceChildren();
      voltar.style.visibility = n > 0 && n < 4 ? 'visible' : 'hidden';
      preench.style.width = (n / 4 * 100) + '%';
      var eco = criar('p', 'cm-eco');
      eco.setAttribute('aria-live', 'polite');
      var prox;

      if (n === 0) {
        fala('Oi! Com 3 perguntas eu calculo suas metas do dia.');
        acao('Começar', function () { ir(1); });
        acao('Agora não', fechar, 'cm-sec');
      } else if (n === 1) {
        fala('Qual é o seu objetivo?');
        prox = acao('Continuar', function () { ir(2); });
        prox.disabled = true;
        opcoes(OBJETIVOS, 'objetivo', eco, prox);
      } else if (n === 2) {
        fala('Me conta um pouco sobre você.');
        prox = acao('Continuar', function () { ir(3); });
        var checar = function () {
          prox.disabled = !(dentro(r.peso, 20, 400) && dentro(r.altura, 100, 250) && dentro(r.idade, 12, 120));
        };
        var campos = criar('div', 'cm-campos');
        campos.appendChild(campoNumero('Peso (kg)', 'peso', 20, 400, checar));
        campos.appendChild(campoNumero('Altura (cm)', 'altura', 100, 250, checar));
        campos.appendChild(campoNumero('Idade', 'idade', 12, 120, checar));
        var l = criar('label', '', 'Sexo (opcional, ajuda no cálculo)');
        var s = criar('select');
        [['', 'Prefiro não dizer'], ['F', 'Feminino'], ['M', 'Masculino']].forEach(function (o) { s.appendChild(new Option(o[1], o[0])); });
        s.value = r.sexo;
        s.addEventListener('change', function () { r.sexo = s.value; });
        l.appendChild(s);
        campos.appendChild(l);
        corpo.appendChild(campos);
        checar();
      } else if (n === 3) {
        fala('Quanto você se movimenta?');
        prox = acao('Ver minhas metas', function () { salvar(prox, eco); });
        prox.disabled = true;
        opcoes(ATIVIDADES, 'atividade', eco, prox);
      } else {
        fala(meta ? 'Pronto! Essa é sua meta de hoje.' : 'Pronto! Salvei seus dados.');
        if (meta) {
          corpo.appendChild(criar('p', 'cm-meta', Math.round(meta).toLocaleString('pt-BR')));
          corpo.appendChild(criar('p', 'cm-eco', 'kcal por dia. É uma estimativa e não substitui um nutricionista.'));
        }
        acao('Registrar minha primeira refeição', function () { location.href = '/diario'; });
        acao('Conhecer o resto do site', function () { fechar(); if (window.NLSalus) window.NLSalus.tour(); }, 'cm-sec');
      }
      corpo.appendChild(eco);
      var foco = rodape.querySelector('button:not(:disabled)') || corpo.querySelector('button, input');
      if (janela.open && foco) foco.focus({ preventScroll: true });
    }

    ir(0);
    janela.showModal();
  }

  function buscarPerfil() { return api('/api/usuarios/perfil').catch(function () { return null; }); }

  window.NLComeco = {
    abrir: function () { return buscarPerfil().then(function (p) { abrir(p || {}); }); },
    /** Primeiro acesso: quem ainda não tem os dados responde as perguntas; os outros recebem o tour. */
    primeiroAcesso: function (tour) {
      buscarPerfil().then(function (p) {
        if (p && p.nome && !(p.peso && p.altura && p.idade) && window.HTMLDialogElement) abrir(p);
        else tour();
      });
    },
  };

  if (/[?&]comecar\b/.test(location.search)) window.NLComeco.abrir();
})();
