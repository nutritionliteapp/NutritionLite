/*
 * Perfil completo: resumo, corpo e energia, evolução do peso, preferências alimentares e constância.
 * Tudo vem de GET /api/usuarios/perfil/completo (já calculado no servidor). Nada é inventado aqui:
 * quando falta um dado, o cartão diz qual dado falta e onde preencher.
 * A tela é montada só com DOM e textContent: nenhum dado da pessoa entra como HTML.
 */
(function () {
  'use strict';

  var principal = document.querySelector('.main-column');
  if (!principal || !window.fetch) return;
  var token = null;
  try { token = localStorage.getItem('token'); } catch (_) { /* sem storage */ }
  if (!token) return; // sem login o perfil.html já redireciona

  var SVG = 'http://www.w3.org/2000/svg';
  var nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  var nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var ni = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function svg(tag, attrs) {
    var e = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function api(url, metodo, corpo) {
    var cab = { Authorization: 'Bearer ' + token };
    if (corpo) cab['Content-Type'] = 'application/json';
    return fetch(url, { method: metodo || 'GET', headers: cab, body: corpo ? JSON.stringify(corpo) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.mensagem || 'Não foi possível concluir agora.'); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function cartao(id, titulo, subtitulo) {
    var c = criar('section', 'card pc-cartao');
    c.id = id;
    var cab = criar('div', 'card-header');
    cab.appendChild(criar('h1', '', titulo));
    c.appendChild(cab);
    if (subtitulo) c.appendChild(criar('p', 'pc-sub', subtitulo));
    return c;
  }
  function kpi(valor, rotulo, nota, unidade) {
    var k = criar('div', 'pc-kpi');
    var v = criar('div', 'pc-kpi-valor', valor);
    if (unidade) v.appendChild(criar('span', 'pc-unidade', unidade));
    k.appendChild(v);
    k.appendChild(criar('div', 'pc-kpi-rotulo', rotulo));
    if (nota) k.appendChild(criar('div', 'pc-kpi-nota', nota));
    return k;
  }
  function item(rotulo, valor, unidade) {
    var i = criar('div', 'stat-item');
    i.appendChild(criar('span', 'stat-label', rotulo));
    var v = criar('div', 'stat-value', valor);
    if (unidade) v.appendChild(criar('span', '', unidade));
    i.appendChild(v);
    return i;
  }
  var OBJETIVOS = { perder_peso: 'Perder gordura', ganhar_massa: 'Ganhar massa', manter_saude: 'Manter a saúde' };

  /* ---------- Resumo ---------- */
  function montarResumo(d) {
    var c = cartao('resumo-card', 'Seu resumo');
    var corpo = d.corpo || {};
    var grade = criar('div', 'pc-kpis');
    var imc = corpo.imc;
    grade.appendChild(imc
      ? kpi(nf.format(imc.valor), 'IMC', imc.categoria || 'Menor de 18 anos: veja com um profissional')
      : kpi('--', 'IMC', 'Informe peso, altura e idade'));
    grade.appendChild(d.metas
      ? kpi(ni.format(d.metas.kcal), 'Meta diária', 'estimativa', 'kcal')
      : kpi('--', 'Meta diária', 'Faltam dados do perfil'));
    grade.appendChild(d.agua
      ? kpi(nf.format(d.agua.ml / 1000), 'Água por dia', d.agua.copos + ' copos de ' + d.agua.ml_por_copo + ' ml', 'L')
      : kpi('--', 'Água por dia', 'Informe seu peso'));
    var seq = d.atividade ? d.atividade.sequencia_atual : 0;
    grade.appendChild(kpi(String(seq), 'Sequência', seq === 1 ? 'dia seguido no diário' : 'dias seguidos no diário'));
    c.appendChild(grade);

    var comp = d.completude;
    if (comp) {
      var bloco = criar('div', 'pc-completude');
      var linha = criar('div', 'pc-completude-linha');
      linha.appendChild(criar('strong', '', 'Perfil ' + comp.pct + '% completo'));
      var barra = criar('div', 'pc-barra');
      barra.setAttribute('role', 'progressbar');
      barra.setAttribute('aria-valuemin', '0');
      barra.setAttribute('aria-valuemax', '100');
      barra.setAttribute('aria-valuenow', String(comp.pct));
      barra.setAttribute('aria-label', 'Perfil completo');
      var enche = criar('i');
      enche.style.width = comp.pct + '%';
      barra.appendChild(enche);
      linha.appendChild(barra);
      bloco.appendChild(linha);
      if (comp.faltando.length) {
        var ondeEstao = { peso: '#info-card', altura: '#info-card', idade: '#info-card', sexo: '#info-card', atividade: '#info-card', objetivo: '#goals-card', 'peso-alvo': '#goals-card', preferencias: '#prefs-card' };
        var lista = criar('p', 'pc-faltando', 'Para afinar suas metas, falta: ');
        comp.faltando.forEach(function (f, i) {
          var a = criar('a', '', f.texto);
          a.href = ondeEstao[f.id] || '#info-card';
          lista.appendChild(a);
          if (i < comp.faltando.length - 1) lista.appendChild(document.createTextNode(', '));
        });
        lista.appendChild(document.createTextNode('.'));
        bloco.appendChild(lista);
      } else {
        bloco.appendChild(criar('p', 'pc-faltando', 'Tudo preenchido. Suas metas estão o mais precisas que conseguimos.'));
      }
      c.appendChild(bloco);
    }
    return c;
  }

  /* ---------- Corpo e energia ---------- */
  function escalaImc(valor) {
    var caixa = criar('div', 'pc-escala');
    var faixas = [['Abaixo', 15, 18.5], ['Adequado', 18.5, 25], ['Sobrepeso', 25, 30], ['Obesidade', 30, 40]];
    var trilho = criar('div', 'pc-escala-trilho');
    faixas.forEach(function (f) {
      var seg = criar('span', 'pc-faixa');
      seg.style.flexGrow = String(f[2] - f[1]);
      seg.title = f[0];
      trilho.appendChild(seg);
    });
    var pos = Math.max(0, Math.min(1, (valor - 15) / (40 - 15)));
    var marca = criar('i', 'pc-marca');
    marca.style.left = (pos * 100) + '%';
    marca.setAttribute('aria-hidden', 'true');
    trilho.appendChild(marca);
    caixa.appendChild(trilho);
    var rotulos = criar('div', 'pc-escala-rotulos');
    ['15', '18,5', '25', '30', '40'].forEach(function (t) { rotulos.appendChild(criar('span', '', t)); });
    caixa.appendChild(rotulos);
    return caixa;
  }

  function montarCorpo(d) {
    var c = cartao('corpo-card', 'Seu corpo e suas metas', 'Cálculos educativos a partir dos seus dados. Não substituem um nutricionista.');
    var corpo = d.corpo || {};
    var imc = corpo.imc;
    if (imc) {
      var bloco = criar('div', 'pc-bloco');
      bloco.appendChild(criar('h2', 'pc-h', 'Índice de massa corporal'));
      var linha = criar('p', 'pc-linha');
      linha.appendChild(criar('strong', 'pc-grande', nf.format(imc.valor)));
      linha.appendChild(document.createTextNode(imc.categoria ? ' ' + imc.categoria : ' Para menores de 18 anos o IMC usa curvas próprias. Converse com um profissional.'));
      bloco.appendChild(linha);
      if (imc.adulto) bloco.appendChild(escalaImc(imc.valor));
      if (imc.faixa_saudavel_kg) {
        bloco.appendChild(criar('p', 'pc-nota', 'Para a sua altura, a faixa de peso considerada adequada vai de ' + nf.format(imc.faixa_saudavel_kg[0]) + ' a ' + nf.format(imc.faixa_saudavel_kg[1]) + ' kg.'));
      }
      bloco.appendChild(criar('p', 'pc-nota', 'O IMC não separa músculo de gordura: quem treina pode ter um valor alto sem excesso de gordura.'));
      c.appendChild(bloco);
    } else {
      c.appendChild(criar('p', 'pc-vazio', 'Informe peso, altura e idade em Informações pessoais para ver seu IMC e suas metas.'));
    }

    if (d.energia) {
      var e = criar('div', 'pc-bloco');
      e.appendChild(criar('h2', 'pc-h', 'Gasto de energia'));
      var g = criar('div', 'stats-grid');
      g.appendChild(item('Metabolismo basal', ni.format(d.energia.tmb), 'kcal'));
      g.appendChild(item('Gasto com sua rotina', ni.format(d.energia.gasto_kcal), 'kcal'));
      e.appendChild(g);
      e.appendChild(criar('p', 'pc-nota', 'Metabolismo basal é o que o corpo gasta em repouso. O gasto com a rotina soma o seu nível de atividade.'));
      c.appendChild(e);
    }

    if (d.metas) {
      var m = criar('div', 'pc-bloco');
      m.appendChild(criar('h2', 'pc-h', 'Metas diárias estimadas' + (d.objetivo && OBJETIVOS[d.objetivo.chave] ? ' para ' + OBJETIVOS[d.objetivo.chave].toLowerCase() : '')));
      var mg = criar('div', 'stats-grid');
      mg.appendChild(item('Calorias', ni.format(d.metas.kcal), 'kcal'));
      var p = item('Proteínas', ni.format(d.metas.proteina_g), 'g'); p.classList.add('macro-prot');
      var cb = item('Carboidratos', ni.format(d.metas.carboidratos_g), 'g'); cb.classList.add('macro-carb');
      var gd = item('Gorduras', ni.format(d.metas.gordura_g), 'g'); gd.classList.add('macro-fat');
      mg.appendChild(p); mg.appendChild(cb); mg.appendChild(gd);
      mg.appendChild(item('Fibras', ni.format(d.metas.fibra_g), 'g'));
      if (d.agua) mg.appendChild(item('Água', nf.format(d.agua.ml / 1000), 'L'));
      m.appendChild(mg);
      m.appendChild(criar('p', 'pc-nota', d.metas.precisao === 'completa'
        ? 'Calculado com sexo e rotina de exercícios informados.'
        : 'Informe sexo e rotina de exercícios para deixar esta estimativa mais precisa.'));
      c.appendChild(m);
    }

    if (corpo.relacao_cintura_altura) {
      var r = criar('div', 'pc-bloco');
      r.appendChild(criar('h2', 'pc-h', 'Cintura em relação à altura'));
      var rl = criar('p', 'pc-linha');
      rl.appendChild(criar('strong', 'pc-grande', nf2.format(corpo.relacao_cintura_altura.valor)));
      rl.appendChild(document.createTextNode(corpo.relacao_cintura_altura.adequada
        ? ' Abaixo de 0,5: dentro da referência mais usada.'
        : ' Acima de 0,5: vale conversar com um profissional de saúde.'));
      r.appendChild(rl);
      c.appendChild(r);
    }
    return c;
  }

  /* ---------- Evolução do peso ---------- */
  function linhaDoPeso(serie) {
    var L = 600; var A = 150; var pad = 16;
    var pesos = serie.map(function (p) { return p.peso; });
    var min = Math.min.apply(null, pesos); var max = Math.max.apply(null, pesos);
    if (max - min < 1) { min -= 0.5; max += 0.5; }
    var x = function (i) { return pad + (serie.length === 1 ? 0 : (i / (serie.length - 1)) * (L - pad * 2)); };
    var y = function (v) { return pad + (1 - (v - min) / (max - min)) * (A - pad * 2); };
    var s = svg('svg', { viewBox: '0 0 ' + L + ' ' + A, class: 'pc-grafico', role: 'img', preserveAspectRatio: 'none' });
    var primeiro = serie[0]; var ultimo = serie[serie.length - 1];
    s.setAttribute('aria-label', 'Evolução do peso de ' + nf.format(primeiro.peso) + ' kg para ' + nf.format(ultimo.peso) + ' kg');
    s.appendChild(svg('polyline', { points: serie.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.peso).toFixed(1); }).join(' '), class: 'pc-linha-peso', fill: 'none', 'vector-effect': 'non-scaling-stroke' }));
    serie.forEach(function (p, i) {
      if (serie.length > 30 && i !== serie.length - 1) return;
      s.appendChild(svg('circle', { cx: x(i).toFixed(1), cy: y(p.peso).toFixed(1), r: 4, class: 'pc-ponto' }));
    });
    return s;
  }
  function dataCurta(iso) {
    var p = String(iso).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] : iso;
  }

  function montarPeso(d) {
    var c = cartao('peso-card', 'Evolução do peso');
    var p = d.peso || {};
    var serie = (p.serie || []).filter(function (s) { return Number.isFinite(s.peso); });
    if (serie.length >= 2) {
      c.appendChild(linhaDoPeso(serie));
      var datas = criar('div', 'pc-datas');
      datas.appendChild(criar('span', '', dataCurta(serie[0].data) + ' · ' + nf.format(serie[0].peso) + ' kg'));
      datas.appendChild(criar('span', '', dataCurta(serie[serie.length - 1].data) + ' · ' + nf.format(serie[serie.length - 1].peso) + ' kg'));
      c.appendChild(datas);
    } else {
      c.appendChild(criar('p', 'pc-vazio', 'O gráfico aparece quando você atualizar o peso em dias diferentes. Cada vez que salvar um novo peso em Informações pessoais, ele entra aqui.'));
    }
    if (p.alvo !== null && p.alvo !== undefined && p.atual !== null && p.atual !== undefined) {
      var meta = criar('div', 'pc-meta');
      var titulo = p.falta_kg === 0 || p.progresso_pct === 100
        ? 'Você chegou ao peso alvo de ' + nf.format(p.alvo) + ' kg.'
        : 'Faltam ' + nf.format(p.falta_kg) + ' kg para o peso alvo de ' + nf.format(p.alvo) + ' kg.';
      meta.appendChild(criar('strong', '', titulo));
      if (p.progresso_pct !== null) {
        var barra = criar('div', 'pc-barra');
        barra.setAttribute('role', 'progressbar');
        barra.setAttribute('aria-valuemin', '0');
        barra.setAttribute('aria-valuemax', '100');
        barra.setAttribute('aria-valuenow', String(p.progresso_pct));
        barra.setAttribute('aria-label', 'Caminho até o peso alvo');
        var enche = criar('i'); enche.style.width = p.progresso_pct + '%';
        barra.appendChild(enche);
        meta.appendChild(barra);
        meta.appendChild(criar('span', 'pc-nota', p.progresso_pct + '% do caminho desde o primeiro peso registrado.'));
      }
      c.appendChild(meta);
    } else {
      c.appendChild(criar('p', 'pc-nota', 'Defina um peso alvo em Objetivos e metas para acompanhar o caminho até ele.'));
    }
    return c;
  }

  /* ---------- Preferências alimentares ---------- */
  function montarPreferencias(d) {
    var prefs = d.preferencias;
    if (!prefs || prefs.disponivel === false) return null; // tabela ainda não habilitada neste servidor
    var c = cartao('prefs-card', 'Preferências alimentares', 'A Salus e o cardápio passam a respeitar o que você marcar aqui. Você pode mudar ou apagar quando quiser.');
    var f = criar('form', 'pc-form');
    f.noValidate = true;
    f.autocomplete = 'off';

    var grupo = criar('fieldset', 'pc-grupo');
    grupo.appendChild(criar('legend', '', 'Eu sigo ou evito'));
    var opcoes = criar('div', 'pc-opcoes');
    (d.restricoes_disponiveis || []).forEach(function (r) {
      var l = criar('label', 'pc-opcao');
      var i = criar('input');
      i.type = 'checkbox'; i.name = 'restricoes'; i.value = r.chave;
      i.checked = prefs.restricoes.indexOf(r.chave) !== -1;
      l.appendChild(i);
      l.appendChild(criar('span', '', r.texto.charAt(0).toUpperCase() + r.texto.slice(1).replace(/ \(.*\)$/, '')));
      opcoes.appendChild(l);
    });
    grupo.appendChild(opcoes);
    f.appendChild(grupo);

    function campo(rotulo, el, dica) {
      var l = criar('label', 'pc-campo');
      l.appendChild(criar('span', '', rotulo));
      l.appendChild(el);
      if (dica) l.appendChild(criar('small', '', dica));
      f.appendChild(l);
      return el;
    }
    var alergias = criar('textarea'); alergias.rows = 2; alergias.maxLength = 300; alergias.value = prefs.alergias || '';
    alergias.placeholder = 'Ex.: amendoim, camarão, leite';
    campo('Alergias e intolerâncias', alergias, 'A Salus nunca vai sugerir o que estiver aqui.');
    var naoGosto = criar('input'); naoGosto.type = 'text'; naoGosto.maxLength = 300; naoGosto.value = prefs.nao_gosto || '';
    naoGosto.placeholder = 'Ex.: fígado, jiló, coentro';
    campo('Alimentos de que não gosto', naoGosto);
    var refeicoes = criar('select');
    refeicoes.appendChild(new Option('Prefiro não dizer', ''));
    for (var n = 2; n <= 7; n++) refeicoes.appendChild(new Option(n + ' refeições', String(n)));
    refeicoes.value = prefs.refeicoes_dia ? String(prefs.refeicoes_dia) : '';
    campo('Refeições por dia', refeicoes);
    var cintura = criar('input'); cintura.type = 'number'; cintura.step = 'any'; cintura.min = '40'; cintura.max = '250'; cintura.inputMode = 'decimal';
    cintura.value = prefs.cintura_cm !== null && prefs.cintura_cm !== undefined ? String(prefs.cintura_cm) : '';
    cintura.placeholder = 'Ex.: 82';
    campo('Cintura (cm)', cintura, 'Medida na altura do umbigo. Opcional: usamos só para a relação cintura e altura.');

    var rodape = criar('div', 'pc-acoes');
    var salvar = criar('button', 'btn btn-primary', 'Salvar preferências');
    salvar.type = 'submit';
    var msg = criar('p', 'pc-msg');
    msg.setAttribute('role', 'status');
    rodape.appendChild(salvar); rodape.appendChild(msg);
    f.appendChild(rodape);

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      salvar.disabled = true;
      msg.className = 'pc-msg'; msg.textContent = 'Salvando...';
      var marcadas = Array.prototype.map.call(f.querySelectorAll('input[name="restricoes"]:checked'), function (i) { return i.value; });
      api('/api/usuarios/preferencias', 'PUT', {
        restricoes: marcadas, alergias: alergias.value, nao_gosto: naoGosto.value,
        refeicoes_dia: refeicoes.value, cintura_cm: cintura.value,
      }).then(function () {
        msg.className = 'pc-msg pc-ok'; msg.textContent = 'Preferências salvas.';
        atualizarResumo();
      }).catch(function (err) {
        msg.className = 'pc-msg pc-erro'; msg.textContent = err.message;
      }).then(function () { salvar.disabled = false; });
    });
    c.appendChild(f);
    return c;
  }

  /* ---------- Constância e conquistas ---------- */
  function montarAtividade(d) {
    var a = d.atividade || {};
    var c = cartao('atividade-card', 'Sua constância');
    var g = criar('div', 'stats-grid');
    g.appendChild(item('Dias com registro (30 dias)', String(a.dias_30 || 0), 'dias'));
    g.appendChild(item('Sequência atual', String(a.sequencia_atual || 0), 'dias'));
    g.appendChild(item('Melhor sequência', String(a.melhor_sequencia || 0), 'dias'));
    g.appendChild(item('Refeições registradas', ni.format(a.total_itens || 0), 'itens'));
    if (a.media_kcal_7d !== null && a.media_kcal_7d !== undefined) {
      g.appendChild(item('Média de calorias (7 dias)', ni.format(a.media_kcal_7d), 'kcal'));
      g.appendChild(item('Média de proteína (7 dias)', ni.format(a.media_proteina_7d || 0), 'g'));
    }
    g.appendChild(item('Dias com água registrada', String(a.dias_com_agua_30 || 0), 'de 30'));
    c.appendChild(g);
    if (a.dias_media_7d) c.appendChild(criar('p', 'pc-nota', 'As médias consideram só os dias em que você registrou refeições.'));

    var lista = criar('ul', 'pc-conquistas');
    lista.setAttribute('aria-label', 'Conquistas');
    (d.conquistas || []).forEach(function (q) {
      var li = criar('li', 'pc-conquista' + (q.conquistada ? ' pc-feita' : ''));
      li.appendChild(criar('strong', '', q.titulo));
      li.appendChild(criar('span', '', q.descricao));
      li.appendChild(criar('em', '', q.conquistada ? 'Conquistada' : (q.progresso ? q.progresso.atual + ' de ' + q.progresso.total : 'Ainda não')));
      lista.appendChild(li);
    });
    c.appendChild(lista);
    return c;
  }

  /* ---------- Montagem ---------- */
  var cartoes = {};
  function montar(d) {
    var info = document.getElementById('info-card');
    var metas = document.getElementById('goals-card');
    // âncora das demais seções: o cartão de lembretes (ou o de aparência, se faltar)
    var ancora = document.getElementById('lembretes-card') || document.getElementById('aparencia-card');

    // "Objetivos e metas" fica logo abaixo das informações pessoais
    if (info && metas && metas.previousElementSibling !== info) principal.insertBefore(metas, info.nextSibling);

    var novos = {
      resumo: montarResumo(d), corpo: montarCorpo(d), peso: montarPeso(d),
      prefs: montarPreferencias(d), atividade: montarAtividade(d),
    };
    Object.keys(cartoes).forEach(function (k) { if (cartoes[k] && cartoes[k].parentNode) cartoes[k].remove(); });
    cartoes = {};
    if (novos.resumo) { cartoes.resumo = novos.resumo; principal.insertBefore(novos.resumo, info || principal.firstChild); }
    ['corpo', 'peso', 'prefs', 'atividade'].forEach(function (k) {
      if (!novos[k]) return;
      cartoes[k] = novos[k];
      principal.insertBefore(novos[k], ancora);
    });

    var membro = document.getElementById('sidebar-membro');
    if (!membro) {
      membro = criar('p', 'perfil-membro');
      membro.id = 'sidebar-membro';
      var email = document.getElementById('sidebar-email');
      if (email && email.parentNode) email.parentNode.insertBefore(membro, email.nextSibling);
    }
    if (d.usuario && d.usuario.membro_desde) {
      var dt = new Date(d.usuario.membro_desde + 'T12:00:00');
      membro.textContent = 'No NutritionLite desde ' + dt.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      membro.hidden = false;
    } else {
      membro.hidden = true;
    }
  }

  /* depois de salvar as preferências, refaz resumo, corpo e constância sem recarregar a página */
  function atualizarResumo() {
    api('/api/usuarios/perfil/completo').then(function (d) {
      var info = document.getElementById('info-card');
      var ancora = document.getElementById('lembretes-card') || document.getElementById('aparencia-card');
      var troca = function (k, node, antes) {
        if (cartoes[k] && cartoes[k].parentNode) cartoes[k].replaceWith(node); else principal.insertBefore(node, antes);
        cartoes[k] = node;
      };
      troca('resumo', montarResumo(d), info);
      troca('corpo', montarCorpo(d), ancora);
      troca('atividade', montarAtividade(d), ancora);
    }).catch(function () { /* o resumo antigo continua na tela */ });
  }

  api('/api/usuarios/perfil/completo').then(montar).catch(function (err) {
    if (err.status === 401) return;
    var aviso = criar('p', 'pc-vazio', 'Não foi possível carregar seu resumo agora. Atualize a página para tentar de novo.');
    var c = cartao('resumo-card', 'Seu resumo');
    c.appendChild(aviso);
    principal.insertBefore(c, principal.firstChild);
  });
})();
