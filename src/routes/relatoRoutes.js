const express = require('express');
const { limiteRelato } = require('../middlewares/rateLimiter');
const { criar } = require('../controllers/relatoController');

const router = express.Router();

/**
 * @swagger
 * /api/relatos:
 *   post:
 *     summary: Envia um relato de problema para o suporte (logado ou não)
 *     tags: [Suporte]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [tipo, mensagem]
 *             properties:
 *               tipo: { type: string, enum: [bug, login, dados, sugestao, outro] }
 *               mensagem: { type: string, minLength: 10, maxLength: 2000 }
 *               email: { type: string, description: "Só para visitante; quem está logado responde pelo e-mail da conta" }
 *               pagina: { type: string, example: /diario }
 *     responses:
 *       202: { description: Relato enviado }
 *       400: { description: Dados inválidos }
 *       429: { description: Muitos envios }
 *       503: { description: E-mail indisponível no momento }
 */
router.post('/', limiteRelato, criar);

module.exports = router;
