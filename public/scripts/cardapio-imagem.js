/*
 * "Compartilhar imagem": desenha o cardápio da semana e a lista de compras num PNG, no próprio aparelho,
 * e abre o compartilhar do celular (ou baixa o arquivo). Nada vai para o servidor.
 */
(function () {
  'use strict';
  var copiar = document.getElementById('btnCopiar');
  if (!copiar) return;

  var L = 1080, M = 64;
  var COR = { fundo: '#f2fcf6', tinta: '#06281b', suave: '#35574a', mint: '#55e098' };
  var moeda = function (v) { return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };

  function quebrar(ctx, texto, largura) {
    var linhas = [], atual = '';
    String(texto).split(' ').forEach(function (p) {
      var teste = atual ? atual + ' ' + p : p;
      if (atual && ctx.measureText(teste).width > largura) { linhas.push(atual); atual = p; } else atual = teste;
    });
    if (atual) linhas.push(atual);
    return linhas;
  }

  /** Lista de [texto, tamanho, cor, negrito, espaço antes]; a altura da imagem sai dela. */
  function blocos(c) {
    var b = [['Cardápio da semana', 62, COR.tinta, true, 0], ['Estimativa de ' + moeda(c.total_semana.custo) + (c.orcamento ? ' para um orçamento de ' + moeda(c.orcamento) : ''), 32, COR.suave, false, 12]];
    c.dias.forEach(function (d) {
      b.push([d.dia, 38, COR.tinta, true, 36]);
      d.refeicoes.forEach(function (r) {
        b.push([r.nome + ': ' + r.itens.map(function (i) { return i.alimento; }).join(', '), 27, COR.tinta, false, 8]);
      });
    });
    b.push(['Lista de compras', 46, COR.tinta, true, 52]);
    c.lista_compras.forEach(function (i) {
      b.push(['• ' + i.alimento + ': ' + Math.round(i.quantidade_g).toLocaleString('pt-BR') + ' g', 27, COR.tinta, false, 6]);
    });
    b.push(['Preços estimados. nutritionlite.com.br', 26, COR.suave, false, 40]);
    return b;
  }

  function desenhar(c) {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var fonte = function (tam, negrito) { return (negrito ? '700 ' : '400 ') + tam + 'px ' + (negrito ? "'Bricolage Grotesque', " : '') + 'system-ui, sans-serif'; };
    var linhas = [], y = M + 20;
    blocos(c).forEach(function (b) {
      ctx.font = fonte(b[1], b[3]);
      y += b[4];
      quebrar(ctx, b[0], L - 2 * M).forEach(function (t) {
        y += Math.round(b[1] * 1.35);
        linhas.push([t, y, ctx.font, b[2]]);
      });
    });
    canvas.width = L;
    canvas.height = y + M;
    ctx.fillStyle = COR.fundo;
    ctx.fillRect(0, 0, L, canvas.height);
    ctx.fillStyle = COR.mint;
    ctx.fillRect(0, 0, L, 18);
    linhas.forEach(function (l) {
      ctx.font = l[2];
      ctx.fillStyle = l[3];
      ctx.fillText(l[0], M, l[1]);
    });
    return canvas;
  }

  var botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'btn btn-secundario';
  botao.textContent = 'Compartilhar imagem';
  botao.addEventListener('click', function () {
    var c = window.NLCardapio && window.NLCardapio();
    if (!c) return;
    desenhar(c).toBlob(function (blob) {
      if (!blob) return;
      var arquivo = new File([blob], 'cardapio-nutritionlite.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        navigator.share({ files: [arquivo] }).catch(function () { /* a pessoa fechou */ });
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = arquivo.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }, 'image/png');
  });
  copiar.parentNode.insertBefore(botao, copiar.nextSibling);
})();
