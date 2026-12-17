const express = require('express');
const router = express.Router();
const { exigirChave, obterNumeros } = require('../controllers/internoController');

// Uso interno (automações do dono). Fora do Swagger de propósito.
router.get('/numeros', exigirChave, obterNumeros);

module.exports = router;
