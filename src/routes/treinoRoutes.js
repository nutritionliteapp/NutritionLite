/**
 * Treinos do dia vindos do WorkoutLite (mesmo banco, schema treino.*). Só leitura.
 * Sem o WorkoutLite instalado neste banco (tabela ausente), responde { disponivel: false }.
 */
const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddlewares');
const { sql, poolPromise } = require('../config/db');
const logger = require('../utils/logger');

const hojeBrasilia = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

function urlWorkoutLite() {
  const url = String(process.env.WORKOUTLITE_URL || '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url) ? url : null;
}

router.get('/hoje', authMiddleware, async (req, res) => {
  try {
    const pool = await poolPromise;
    const r = await pool.request()
      .input('id', sql.Int, req.usuario.id)
      .input('hoje', sql.VarChar, hojeBrasilia())
      .query(`
        SELECT COUNT(*) AS sessoes, COALESCE(SUM(duracao_min), 0) AS minutos, COALESCE(SUM(kcal), 0) AS kcal,
               COALESCE(SUM(COALESCE(kcal_liquida, kcal * 0.8)), 0) AS kcal_liquida
        FROM treino.sessoes WHERE usuario_id = @id AND data = CAST(@hoje AS DATE)
      `);
    const t = r.recordset[0];
    return res.json({
      disponivel: true,
      url: urlWorkoutLite(),
      sessoes: t.sessoes,
      minutos: t.minutos,
      kcal: Math.round(Number(t.kcal)),
      kcal_liquida: Math.round(Number(t.kcal_liquida)),
    });
  } catch (err) {
    if (err && (err.number === 208 || err.number === 207)) return res.json({ disponivel: false, url: urlWorkoutLite() });
    logger.error(`treino/hoje: ${err.message}`);
    return res.status(500).json({ mensagem: 'Erro interno do servidor.' });
  }
});

module.exports = router;
