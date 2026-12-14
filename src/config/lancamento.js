/**
 * Acesso antecipado e data do lançamento público.
 * Para mudar a data: LANCAMENTO_EM=2027-03-01T09:00:00-03:00 no ambiente (Render).
 * Para tirar o acesso antecipado antes da hora: LANCAMENTO_EM=desligado. Na data, ele some sozinho.
 */
const PADRAO = '2027-02-09T09:00:00-03:00'; // terça de Carnaval
const TRECHO = /<!--lancamento-->([\s\S]*?)<!--\/lancamento-->/g;

/** Data ainda por vir ({ iso, texto }) ou null quando não há mais acesso antecipado. */
function lancamento(agora = new Date()) {
  const valor = String(process.env.LANCAMENTO_EM || '').trim();
  if (valor.toLowerCase() === 'desligado') return null;

  let data = new Date(valor || PADRAO);
  if (Number.isNaN(data.getTime())) data = new Date(PADRAO);
  if (data <= agora) return null;

  return {
    iso: data.toISOString(),
    texto: data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }),
  };
}

/** Preenche os trechos entre <!--lancamento--> e <!--/lancamento-->, ou os remove se o site já foi lançado. */
function aplicarLancamento(html, dados = lancamento()) {
  return html.replace(TRECHO, (_, trecho) =>
    dados ? trecho.split('__LANCAMENTO_ISO__').join(dados.iso).split('__LANCAMENTO_DATA__').join(dados.texto) : ''
  );
}

module.exports = { lancamento, aplicarLancamento };
