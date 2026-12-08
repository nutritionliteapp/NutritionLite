/**
 * Valida variáveis de ambiente obrigatórias no boot.
 * Nunca registra ou retorna valores das variáveis.
 */

const REQUIRED_VARS = [
  'JWT_SECRET',
  'DB_USER',
  'DB_PASSWORD',
  'DB_SERVER',
  'DB_NAME',
];

const crypto = require('crypto');

/** Comprimento mínimo absoluto (falha no boot). */
const JWT_SECRET_MIN_LENGTH = 16;
/** Comprimento recomendado (apenas aviso). */
const JWT_SECRET_RECOMMENDED_LENGTH = 32;

/**
 * SHA-256 de um JWT_SECRET que foi commitado por engano no histórico PÚBLICO do repositório (jul/2025).
 * Quem lê o histórico consegue forjar logins de qualquer conta enquanto esse valor estiver em uso.
 * Só o hash fica aqui (não dá para recuperar o segredo a partir dele): serve para recusar o valor vazado.
 */
const JWT_SECRETS_VAZADOS_SHA256 = Object.freeze([
  '94dbd977900e721e8ebc36360515edfff60a59f113b093124dbc8198802998d7',
]);

function secretVazado(valor, lista = JWT_SECRETS_VAZADOS_SHA256) {
  const hash = crypto.createHash('sha256').update(String(valor).trim(), 'utf8').digest('hex');
  return lista.includes(hash);
}

/**
 * @param {{ exitOnError?: boolean }} [options]
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
function validateEnv(options = {}) {
  const { exitOnError = true, vazados = JWT_SECRETS_VAZADOS_SHA256 } = options;
  const errors = [];
  const warnings = [];

  for (const name of REQUIRED_VARS) {
    const value = process.env[name];
    if (value === undefined || String(value).trim() === '') {
      errors.push(`Variável obrigatória ausente: ${name}`);
    }
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (jwtSecret) {
    const len = String(jwtSecret).trim().length;
    if (len < JWT_SECRET_MIN_LENGTH) {
      errors.push(
        `JWT_SECRET deve ter pelo menos ${JWT_SECRET_MIN_LENGTH} caracteres`
      );
    } else if (len < JWT_SECRET_RECOMMENDED_LENGTH) {
      warnings.push(
        `JWT_SECRET tem menos de ${JWT_SECRET_RECOMMENDED_LENGTH} caracteres; recomenda-se reforçar`
      );
    }

    if (secretVazado(jwtSecret, vazados)) {
      const msg =
        'JWT_SECRET é o valor que vazou no histórico público do GitHub: qualquer pessoa consegue forjar logins. ' +
        'Gere outro com "npm run segredo" e troque no ambiente (Render e .env local)';
      if (process.env.NODE_ENV === 'production') errors.push(msg);
      else warnings.push(msg);
    }
  }

  if (warnings.length > 0 && process.env.NODE_ENV !== 'test') {
    // eslint-disable-next-line no-console
    console.warn(
      ['Avisos de configuração:', ...warnings.map((w) => `  - ${w}`)].join('\n')
    );
  }

  if (errors.length > 0) {
    const message = [
      'Configuração inválida. Corrija as variáveis de ambiente:',
      ...errors.map((e) => `  - ${e}`),
    ].join('\n');

    if (exitOnError && process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.error(message);
      process.exit(1);
    }

    return { ok: false, errors, warnings };
  }

  return { ok: true, errors: [], warnings };
}

module.exports = {
  validateEnv,
  secretVazado,
  REQUIRED_VARS,
  JWT_SECRET_MIN_LENGTH,
  JWT_SECRET_RECOMMENDED_LENGTH,
};
