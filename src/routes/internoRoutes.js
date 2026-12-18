const express = require('express');
const router = express.Router();
const { exigirChave, obterNumeros, enviarLembretes, pararLembretes } = require('../controllers/internoController');

// Uso interno (automações do dono). Fora do Swagger de propósito.
router.get('/numeros', exigirChave, obterNumeros);
router.post('/lembretes', exigirChave, enviarLembretes);

// Link público do rodapé dos lembretes (assinado com HMAC por usuário).
router.get('/parar-lembretes', pararLembretes);

module.exports = router;
