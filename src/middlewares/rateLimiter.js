const rateLimit = require('express-rate-limit');

/*
 * `message` é o formato original; `mensagem` é o campo lido pelo front-end
 * (login, chat, rótulos), que sem ele exibia "undefined".
 */
function respostaLimite(texto) {
  return { status: '429', message: texto, mensagem: texto };
}

const limiteGeral = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Cada tela logada faz várias chamadas de API (dica do dia, diário, busca); 100 esgotava rápido.
  max: parseInt(process.env.LIMITE_GERAL_MAX, 10) > 0 ? parseInt(process.env.LIMITE_GERAL_MAX, 10) : 400,
  message: respostaLimite(
    'Calma aí! Você está fazendo muitas requisições. Tente novamente mais tarde.'
  ),
  skip: (req) => {
    const staticExtensions = [
      '.css',
      '.js',
      '.png',
      '.jpg',
      '.jpeg',
      '.gif',
      '.svg',
      '.ico',
      '.woff',
      '.woff2',
      '.ttf',
      '.avif',
    ];
    return staticExtensions.some((ext) => req.path.endsWith(ext));
  },
});

const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  // Só falhas contam: vários usuários atrás do mesmo IP (escola, wi-fi) não se bloqueiam ao logar com sucesso.
  skipSuccessfulRequests: true,
  message: respostaLimite('Muitas tentativas de login. Tente novamente mais tarde.'),
});

/** Links de uso único (redefinir senha, confirmar e-mail): só links inválidos contam; contador próprio, separado do login. */
const limiteToken = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  message: respostaLimite('Muitas tentativas com links inválidos. Tente novamente mais tarde.'),
});

/**
 * Tentativas de login por CONTA (e-mail), além do limite por IP: quem espalha o ataque por vários IPs
 * contra uma conta só ainda esbarra aqui. Só falhas contam; chave sem o IP (o e-mail é a identidade).
 */
const limiteLoginPorConta = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = req.body && typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `conta:${email.slice(0, 254) || 'sem-email'}`;
  },
  message: respostaLimite('Muitas tentativas para esta conta. Tente novamente em alguns minutos.'),
});

/** Recuperação de senha por CONTA: impede encher a caixa de entrada de alguém trocando de IP. */
const limiteRecuperacaoPorConta = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => {
    const email = req.body && typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `recuperacao:${email.slice(0, 254) || 'sem-email'}`;
  },
  message: respostaLimite('Muitas solicitações de e-mail para este endereço. Confira a caixa de entrada e o spam, ou tente em uma hora.'),
});

/** Rotas que disparam e-mail para um endereço arbitrário (cadastro, recuperação de senha). */
const limiteEmail = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: respostaLimite(
    'Muitas solicitações de e-mail. Aguarde alguns minutos e tente novamente.'
  ),
});

/** Relatos de problema: cada um vira um e-mail para o suporte, então o limite é curto. */
const limiteRelato = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: respostaLimite('Você já enviou vários relatos. Aguarde um pouco antes de enviar outro.'),
});

/** Chat com IA — mais restrito que o limite geral. */
const limiteChat = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: respostaLimite(
    'Limite de mensagens do chat atingido. Aguarde alguns minutos e tente novamente.'
  ),
});

/** Análise de rótulos (visão) — mais restrito que o chat. */
const limiteRotulos = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: respostaLimite(
    'Limite de análises de rótulos atingido. Aguarde alguns minutos e tente novamente.'
  ),
});

module.exports = {
  limiteGeral,
  limiteLogin,
  limiteLoginPorConta,
  limiteToken,
  limiteEmail,
  limiteRecuperacaoPorConta,
  limiteRelato,
  limiteChat,
  limiteRotulos,
};
