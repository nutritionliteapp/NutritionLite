/**
 * Sessão (JWT) do NutritionLite: um só lugar para assinar e verificar.
 *
 * - Algoritmo FIXO (HS256): o verificador nunca aceita outro, mesmo que o cabeçalho do token peça.
 * - Validade curta (1 h) com renovação deslizante (/api/usuarios/renovar), mas com TETO: o token carrega `lg`
 *   (instante do login de verdade) e a renovação é recusada depois de SESSAO_MAX_DIAS. Sem isso, um token
 *   roubado seria renovável para sempre.
 */
const jwt = require('jsonwebtoken');

const ALGORITMO = 'HS256';
const VALIDADE = '1h';
const SESSAO_MAX_DIAS = 7;
const SESSAO_MAX_S = SESSAO_MAX_DIAS * 24 * 60 * 60;

const agoraS = () => Math.floor(Date.now() / 1000);

/** Assina a sessão. `loginEm` (segundos) só é informado na renovação, para manter o instante do login original. */
function assinarSessao({ id, email }, loginEm) {
  return jwt.sign({ id, email, lg: loginEm || agoraS() }, process.env.JWT_SECRET, {
    algorithm: ALGORITMO,
    expiresIn: VALIDADE,
  });
}

/** Verifica o token (assinatura, algoritmo e validade). Lança erro se inválido. */
function verificarSessao(token) {
  return jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITMO] });
}

/** Instante do login original (token antigo, sem `lg`, usa o próprio `iat`). */
function loginOriginal(payload) {
  const lg = Number(payload && payload.lg);
  if (Number.isFinite(lg) && lg > 0) return lg;
  return Number(payload && payload.iat) || agoraS();
}

/** A sessão ainda pode ser renovada? */
function podeRenovar(payload) {
  return agoraS() - loginOriginal(payload) < SESSAO_MAX_S;
}

module.exports = {
  ALGORITMO,
  SESSAO_MAX_DIAS,
  assinarSessao,
  verificarSessao,
  loginOriginal,
  podeRenovar,
};
