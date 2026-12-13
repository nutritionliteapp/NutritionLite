// src/routes/userRoutes.js
const express = require('express');
const router = express.Router();
const foto = require('../controllers/fotoController');
const userController = require('../controllers/userController');
const perfilCompleto = require('../controllers/perfilCompletoController');
const  authMiddleware  = require('../middlewares/authMiddlewares');
const { validarCadastroUsuario, validarLogin, validarReenvioConfirmacao, validarNovaSenha } = require('../middlewares/validacoesUsuarios');
const validarErros = require('../middlewares/validarErros');
const { limiteLogin, limiteLoginPorConta, limiteToken, limiteEmail, limiteRecuperacaoPorConta } = require('../middlewares/rateLimiter');
const { buscarPerfil, buscarDadosDashboard } = require('../controllers/userController');

// cadastro (agora envia email de confirmação)
router.post('/cadastro', limiteEmail, validarCadastroUsuario, validarErros, userController.cadastrarUsuario);

// confirmar email
router.get('/confirmar-email/:token', limiteToken, userController.confirmarEmail);

// reenviar o link de confirmação (resposta sempre neutra; no máximo 1 e-mail por minuto por conta)
router.post('/reenviar-confirmacao', limiteEmail, validarReenvioConfirmacao, validarErros, userController.reenviarConfirmacao);

// login (bloqueia se email não confirmado)
router.post('/login', limiteLogin, limiteLoginPorConta, validarLogin, validarErros, userController.loginUsuario);

// perfil
router.get('/perfil', authMiddleware, buscarPerfil);

// dados do dashboard
router.get('/dashboard', authMiddleware, buscarDadosDashboard);

// perfil completo (IMC, metas, peso até a meta, constância, conquistas) e preferências alimentares
router.get('/perfil/completo', authMiddleware, perfilCompleto.obterCompleto);
router.put('/preferencias', authMiddleware, perfilCompleto.salvarPreferencias);

// Atualização de dados pessoais e metas
router.put('/perfil', authMiddleware, userController.atualizarPerfil);
router.put('/metas', authMiddleware, userController.atualizarMetas);

// deletar usuario
router.delete('/deletar', authMiddleware, userController.deletarUsuario);

/** LGPD: exporta todos os dados do próprio usuário (JSON) */
router.get('/meus-dados', authMiddleware, userController.exportarDados);

/** Renova o token (sessão deslizante) */
router.post('/renovar', authMiddleware, userController.renovarSessao);

/** Foto de perfil (imagem já recortada pelo navegador) */
router.get('/foto', authMiddleware, foto.obterFoto);
router.put('/foto', authMiddleware, foto.salvarFoto);
router.delete('/foto', authMiddleware, foto.removerFoto);

// recuperacao de senha
router.post('/recuperacaodesenha', limiteEmail, limiteRecuperacaoPorConta, userController.forgotPassword);
router.post('/novasenha', limiteToken, validarNovaSenha, validarErros, userController.resetPassword);



module.exports = router;
