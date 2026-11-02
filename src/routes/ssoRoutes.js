const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddlewares');
const { limiteLogin } = require('../middlewares/rateLimiter');
const sso = require('../controllers/ssoController');

/** "Entrar com NutritionLite" para apps parceiros (WorkoutLite) */
router.get('/apps/:app', sso.infoApp);
router.post('/autorizar', limiteLogin, authMiddleware, sso.autorizar);

module.exports = router;
