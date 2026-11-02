/**
 * "Entrar com NutritionLite": a pessoa logada aqui autoriza um app parceiro (ex.: WorkoutLite) e é
 * devolvida a ele com um código de uso único. O app troca o código pela própria sessão lendo/apagando
 * dbo.ssoCodigos (mesmo banco). O endereço de volta é FIXO por app (variável de ambiente): nada vindo
 * da URL vira redirecionamento.
 */
const { sql, poolPromise } = require('../config/db');
const logger = require('../utils/logger');
const { generateTokenPair } = require('../utils/security');

const VALIDADE_CODIGO_S = 120;

const APPS = Object.freeze({
  workoutlite: { nome: 'WorkoutLite', variavel: 'WORKOUTLITE_URL', retorno: '/entrar/nutritionlite' },
});

/** Origem configurada do app (http(s)://host[:porta]) ou null. */
function origemDoApp(app) {
  const cfg = Object.hasOwn(APPS, app) ? APPS[app] : null;
  if (!cfg) return null;
  const origem = String(process.env[cfg.variavel] || '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origem) ? origem : null;
}

const STATE_VALIDO = /^[A-Za-z0-9_-]{16,128}$/;

/** Dados públicos do app, para a tela de autorização. */
const infoApp = (req, res) => {
  const app = req.params.app;
  if (!Object.hasOwn(APPS, app)) return res.status(404).json({ mensagem: 'Aplicativo desconhecido.' });
  const origem = origemDoApp(app);
  if (!origem) return res.status(503).json({ mensagem: `${APPS[app].nome} ainda não está configurado neste servidor.` });
  return res.json({ app, nome: APPS[app].nome, origem });
};

const autorizar = async (req, res) => {
  const app = req.body && req.body.app;
  const state = req.body && req.body.state;
  if (!Object.hasOwn(APPS, String(app))) return res.status(400).json({ mensagem: 'Aplicativo desconhecido.' });
  if (typeof state !== 'string' || !STATE_VALIDO.test(state)) return res.status(400).json({ mensagem: 'Pedido inválido. Volte ao aplicativo e tente de novo.' });
  const origem = origemDoApp(app);
  if (!origem) return res.status(503).json({ mensagem: `${APPS[app].nome} ainda não está configurado neste servidor.` });

  try {
    const pool = await poolPromise;
    const conta = await pool.request().input('id', sql.Int, req.usuario.id)
      .query('SELECT id, email_confirmado FROM usuarios WHERE id = @id');
    const usuario = conta.recordset[0];
    if (!usuario) return res.status(401).json({ mensagem: 'Sessão inválida. Entre novamente.' });
    if (usuario.email_confirmado !== 1 && usuario.email_confirmado !== true) {
      return res.status(403).json({ mensagem: 'Confirme seu e-mail antes de conectar outros aplicativos.' });
    }

    const { token: codigo, hash } = generateTokenPair();
    await pool.request()
      .input('hash', sql.Char(64), hash)
      .input('id', sql.Int, req.usuario.id)
      .input('app', sql.VarChar, app)
      .input('validade', sql.Int, VALIDADE_CODIGO_S)
      .query(`
        DELETE FROM dbo.ssoCodigos WHERE expira_em < SYSUTCDATETIME();
        INSERT INTO dbo.ssoCodigos (codigo_hash, usuario_id, app, expira_em)
        VALUES (@hash, @id, @app, DATEADD(SECOND, @validade, SYSUTCDATETIME()));
      `);

    const destino = new URL(APPS[app].retorno, origem);
    destino.searchParams.set('code', codigo);
    destino.searchParams.set('state', state);
    res.set('Cache-Control', 'no-store');
    return res.json({ redirect: destino.toString() });
  } catch (err) {
    if (err && err.number === 208) {
      return res.status(503).json({ mensagem: 'Conexão entre aplicativos ainda não disponível (migration 008 pendente).' });
    }
    logger.error(`sso autorizar: ${err.message}`);
    return res.status(500).json({ mensagem: 'Erro interno do servidor.' });
  }
};

module.exports = { infoApp, autorizar, origemDoApp, APPS, VALIDADE_CODIGO_S };
