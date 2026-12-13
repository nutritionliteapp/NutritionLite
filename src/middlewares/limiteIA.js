/**
 * Teto diário de usos de IA por usuário logado e no total (protege o custo do Gemini).
 * Ajustável por env: LIMITE_IA_ROTULOS, LIMITE_IA_FOTO, LIMITE_IA_CARDAPIO, LIMITE_IA_CHAT e
 * LIMITE_IA_GLOBAL (teto do dia somando todo mundo, inclusive visitantes; avisa no log aos 80% e 100%).
 * Contadores em memória (por dia de Brasília); só respostas bem-sucedidas consomem.
 */
const logger = require('../utils/logger');

const OFFSET_BRASILIA_MS = 3 * 60 * 60 * 1000;
const PADROES = Object.freeze({ rotulos: 20, foto: 20, cardapio: 5, chat: 40, global: 1500 });
const MAX_CONTADORES = 20000;

const contadores = new Map();
/** Chamadas à IA de hoje, somando todos os recursos e pessoas. */
const geral = { dia: '', usado: 0 };

function diaDeBrasilia(agora = Date.now()) {
  return new Date(agora - OFFSET_BRASILIA_MS).toISOString().slice(0, 10);
}

function limiteDe(recurso) {
  const n = parseInt(process.env[`LIMITE_IA_${recurso.toUpperCase()}`], 10);
  return Number.isInteger(n) && n > 0 ? n : PADROES[recurso] || 10;
}

function limparAntigos() {
  const hoje = diaDeBrasilia();
  for (const [chave, e] of contadores) if (e.dia !== hoje) contadores.delete(chave);
}
setInterval(limparAntigos, 60 * 60 * 1000).unref();

function reservarNoTetoGeral(hoje) {
  if (geral.dia !== hoje) { geral.dia = hoje; geral.usado = 0; }
  const teto = limiteDe('global');
  if (geral.usado >= teto) return false;
  geral.usado += 1;
  if (geral.usado === Math.ceil(teto * 0.8)) logger.warn(`IA: 80% do teto diário usado (${geral.usado} de ${teto})`);
  if (geral.usado === teto) logger.error(`IA: teto diário de ${teto} chamadas atingido; novas chamadas recusadas até meia-noite`);
  return true;
}

function limiteIAUsuario(recurso) {
  return (req, res, next) => {
    // Mensagem de emergência não consome cota nem pode ser barrada (ver chatRoutes).
    if (req.semCota) return next();

    const hoje = diaDeBrasilia();
    if (!reservarNoTetoGeral(hoje)) {
      return res.status(429).json({ mensagem: 'A IA atingiu o limite de hoje. Tente de novo amanhã.', limite_geral: true, recurso });
    }
    // Só devolve o que não custou nada: erro ou resposta que não chamou a IA.
    const semCusto = () => res.statusCode >= 400 || Boolean(res.locals && res.locals.semCustoIA);
    res.on('finish', () => {
      if (semCusto() && geral.dia === diaDeBrasilia() && geral.usado > 0) geral.usado -= 1;
    });

    const usuarioId = req.usuario && req.usuario.id;
    if (!usuarioId) return next(); // visitante: a cota dele é a de limiteVisitante

    const chave = `${recurso}:${usuarioId}`;
    let entrada = contadores.get(chave);
    if (!entrada || entrada.dia !== hoje) {
      if (contadores.size >= MAX_CONTADORES) limparAntigos();
      entrada = { dia: hoje, usado: 0 };
      contadores.set(chave, entrada);
    }

    const limite = limiteDe(recurso);
    if (entrada.usado >= limite) {
      return res.status(429).json({
        mensagem: recurso === 'chat'
          ? `Você atingiu o limite de ${limite} mensagens de hoje com a Salus. Ele renova à meia-noite (horário de Brasília).`
          : `Você atingiu o limite diário de ${limite} análises com IA neste recurso. Ele renova à meia-noite (horário de Brasília).`,
        limite_diario: true,
        recurso,
      });
    }

    entrada.usado += 1;
    res.on('finish', () => {
      if (semCusto() && entrada.dia === diaDeBrasilia() && entrada.usado > 0) entrada.usado -= 1;
    });
    return next();
  };
}

module.exports = { limiteIAUsuario, _test: { contadores, geral, limiteDe, diaDeBrasilia } };
