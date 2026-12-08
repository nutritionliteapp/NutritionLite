/**
 * "Reportar problema": POST /api/relatos
 *
 * A pessoa descreve o problema (logada ou não) e o servidor manda um e-mail estruturado para o suporte
 * (src/config/suporte.js). Nada é gravado no banco e nenhuma credencial é entregue a quem lê a caixa de entrada.
 *
 * Segurança: tudo que a pessoa escreve é tratado como texto (escapado no e-mail), quebras de linha somem do
 * assunto (sem injeção de cabeçalho), há limite de envios por IP e um campo-isca para robôs.
 */
const logger = require('../utils/logger');
const { enviarEmail } = require('../utils/emailService');
const { renderEmail } = require('../utils/emailTemplate');
const { emailSuporte, FORMATO } = require('../config/suporte');
const { verificarSessao } = require('../utils/sessao');
const { version: VERSAO_APP } = require('../../package.json');

const TIPOS = Object.freeze({
  bug: 'Algo não funciona',
  login: 'Não consigo entrar',
  dados: 'Valor ou informação errada',
  sugestao: 'Sugestão',
  outro: 'Outro assunto',
});
const MIN_MENSAGEM = 10;
const MAX_MENSAGEM = 2000;

/** Tira caracteres de controle (menos quebra de linha) e limita o tamanho. */
const limpar = (valor, max) =>
  String(valor ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, max);

const umaLinha = (valor, max) => limpar(valor, max).replace(/\s+/g, ' ');

/** Sessão opcional: quem está logado é identificado pelo token, sem exigir login. */
function usuarioDaSessao(req) {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return null;
  try {
    return verificarSessao(h.slice(7));
  } catch (_) {
    return null;
  }
}

/** Só caminhos do próprio site (nunca uma URL de fora) entram como "página do problema". */
const caminhoDoSite = (valor) => {
  const v = String(valor || '').trim();
  return /^\/[A-Za-z0-9\-_/]{0,80}$/.test(v) ? v : '';
};

const criar = async (req, res) => {
  const corpo = req.body && typeof req.body === 'object' ? req.body : {};

  // Campo-isca: invisível para pessoas. Se veio preenchido é robô; responde "ok" e não envia nada.
  if (String(corpo.site || '').trim() !== '') {
    return res.status(202).json({ mensagem: 'Recebemos o seu relato.' });
  }

  const tipo = Object.hasOwn(TIPOS, String(corpo.tipo)) ? String(corpo.tipo) : '';
  if (!tipo) return res.status(400).json({ mensagem: 'Escolha o tipo do problema.' });

  const mensagem = limpar(corpo.mensagem, MAX_MENSAGEM + 1);
  if (mensagem.length < MIN_MENSAGEM) {
    return res.status(400).json({ mensagem: `Conte um pouco mais (pelo menos ${MIN_MENSAGEM} caracteres).` });
  }
  if (mensagem.length > MAX_MENSAGEM) {
    return res.status(400).json({ mensagem: `O relato é longo demais (máximo de ${MAX_MENSAGEM} caracteres).` });
  }

  const sessao = usuarioDaSessao(req);
  const contatoInformado = umaLinha(corpo.email, 254);
  if (contatoInformado && !FORMATO.test(contatoInformado)) {
    return res.status(400).json({ mensagem: 'O e-mail para resposta não parece válido.' });
  }
  // Logado: responde para o e-mail da conta. Visitante: só se ele informar um.
  const responderPara = (sessao && sessao.email) || contatoInformado || '';

  const pagina = caminhoDoSite(corpo.pagina);
  const dados = {
    tipo,
    pagina: pagina || null,
    conta: sessao ? `#${sessao.id}` : 'visitante',
    navegador: umaLinha(req.get('user-agent'), 200) || null,
    versao: VERSAO_APP,
    enviado_em: new Date().toISOString(),
  };

  const assunto = `[Relato] ${TIPOS[tipo]}: ${umaLinha(mensagem, 60)}`;
  const { html, text } = renderEmail({
    titulo: 'Novo relato de problema',
    preheader: umaLinha(mensagem, 90),
    paragrafos: [
      `Tipo: ${TIPOS[tipo]}`,
      `Conta: ${dados.conta}${responderPara ? ` (responder para ${responderPara})` : ' (sem e-mail para resposta)'}`,
      `Página: ${pagina || 'não informada'}`,
      `Navegador: ${dados.navegador || 'não informado'}`,
      ...mensagem.split(/\n{2,}/).map((p, i) => (i === 0 ? `Mensagem: ${p}` : p)),
    ],
    avisoLink: false,
    rodape: `Dados para triagem: ${JSON.stringify(dados)}`,
  });

  try {
    await enviarEmail(emailSuporte(), assunto, html, text, responderPara ? { replyTo: responderPara } : {});
  } catch (err) {
    // Sem conteúdo nem e-mail da pessoa no log.
    logger.error(`relato: falha ao enviar (${err && err.message ? err.message : err})`);
    return res.status(503).json({
      mensagem: `Não conseguimos enviar agora. Tente de novo em alguns minutos ou escreva para ${emailSuporte()}.`,
    });
  }

  return res.status(202).json({ mensagem: 'Recebemos o seu relato. Obrigado por avisar!' });
};

module.exports = { criar, TIPOS, MIN_MENSAGEM, MAX_MENSAGEM };
