const bcrypt = require('bcrypt');
const { sql, poolPromise } = require('../config/db');
const { assinarSessao, podeRenovar, loginOriginal } = require('../utils/sessao');
const { urlBase } = require('../config/urls');
const { enviarEmailConfirmacao, enviarEmail } = require('../utils/emailService');
const logger = require('../utils/logger');
const { renderPaginaStatus } = require('../utils/paginaStatus');
const { renderEmail } = require('../utils/emailTemplate');
const { NIVEIS_ATIVIDADE } = require('../services/metasDiarias');
const {
  normalizeEmail,
  hashToken,
  generateTokenPair,
  validatePasswordStrength,
} = require('../utils/security');

/** Hash bcrypt (custo 10) de um valor aleatório descartado: gasta o mesmo tempo quando o e-mail não existe. */
const HASH_FALSO = bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), 10);

const MENSAGEM_RECUPERACAO_NEUTRA =
  'Se o e-mail estiver cadastrado, você receberá instruções de recuperação.';

// Cadastro com token de confirmação
const cadastrarUsuario = async (req, res) => {
  try {
    const { nome, senha } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!nome || !email || !senha) {
      return res.status(400).json({ mensagem: 'Todos os campos são obrigatórios' });
    }

    const pwd = validatePasswordStrength(senha);
    if (!pwd.ok) {
      return res.status(400).json({ mensagem: pwd.mensagem });
    }

    const pool = await poolPromise;

    const resultUser = await pool
      .request()
      .input('email', sql.VarChar, email)
      .query('SELECT id FROM usuarios WHERE email = @email');

    // Não revela se o e-mail já existe: resposta neutra.
    if (resultUser.recordset.length > 0) {
      return res.status(201).json({
        mensagem:
          'Se o e-mail for elegível, você receberá um link de confirmação. Verifique também a caixa de Spam.',
      });
    }

    const senhaHash = await bcrypt.hash(senha, 10);
    const { token, hash } = generateTokenPair();
    const expira = new Date(Date.now() + 60 * 60 * 1000);

    const inserir = (comConsentimento) =>
      pool
        .request()
        .input('nome', sql.VarChar, String(nome).trim().slice(0, 120))
        .input('email', sql.VarChar, email)
        .input('senha', sql.VarChar, senhaHash)
        .input('token', sql.VarChar, hash)
        .input('expira', sql.DateTime, expira)
        .query(`
          INSERT INTO usuarios (nome, email, senha_hash, data_cadastro, ultima_atualizacao, token_confirmacao, token_expira, email_confirmado${comConsentimento ? ', consentimento_saude_em' : ''})
          VALUES (@nome, @email, @senha, GETDATE(), GETDATE(), @token, @expira, 0${comConsentimento ? ', SYSUTCDATETIME()' : ''})
        `);
    try {
      await inserir(true); // a data do aceite fica guardada como prova do consentimento
    } catch (err) {
      if (!(err && err.number === 207)) throw err;
      await inserir(false); // migration 014 ainda não aplicada
    }

    try {
      await enviarEmailConfirmacao(email, nome, token);
    } catch (err) {
      logger.error(`Erro enviando email de confirmação: ${err.message}`);
    }

    return res.status(201).json({
      mensagem:
        'Se o e-mail for elegível, você receberá um link de confirmação. Verifique também a caixa de Spam.',
    });
  } catch (error) {
    // 2627/2601: violação do índice único de e-mail (envio duplo simultâneo) — mesma resposta neutra do "já existe".
    if (error.number === 2627 || error.number === 2601) {
      return res.status(201).json({
        mensagem:
          'Se o e-mail for elegível, você receberá um link de confirmação. Verifique também a caixa de Spam.',
      });
    }
    logger.error(`cadastrarUsuario: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro interno do servidor' });
  }
};

const MENSAGEM_REENVIO_NEUTRA =
  'Se o e-mail estiver cadastrado e ainda não confirmado, enviamos um novo link. Verifique também a caixa de Spam.';
const VALIDADE_TOKEN_CONFIRMACAO_MS = 60 * 60 * 1000;
/** Intervalo mínimo entre dois e-mails de confirmação para a mesma conta. */
const INTERVALO_REENVIO_MS = 60 * 1000;

// Reenvio do link de confirmação (quem perdeu o e-mail ficava sem saída). Resposta sempre neutra.
const reenviarConfirmacao = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ mensagem: 'Email é obrigatório.' });
    }

    const pool = await poolPromise;
    const result = await pool
      .request()
      .input('email', sql.VarChar, email)
      .query(
        'SELECT id, nome, email_confirmado, token_expira FROM usuarios WHERE email = @email'
      );

    const usuario = result.recordset[0];
    const pendente =
      usuario && usuario.email_confirmado !== 1 && usuario.email_confirmado !== true;

    if (pendente) {
      // token_expira = momento da emissão + 1 h, então dá para saber quando o último link saiu sem coluna nova.
      const emitidoEm = usuario.token_expira
        ? new Date(usuario.token_expira).getTime() - VALIDADE_TOKEN_CONFIRMACAO_MS
        : 0;

      if (Date.now() - emitidoEm >= INTERVALO_REENVIO_MS) {
        const { token, hash } = generateTokenPair();
        const expira = new Date(Date.now() + VALIDADE_TOKEN_CONFIRMACAO_MS);

        await pool
          .request()
          .input('id', sql.Int, usuario.id)
          .input('token', sql.VarChar, hash)
          .input('expira', sql.DateTime, expira)
          .query(`
            UPDATE usuarios
            SET token_confirmacao = @token, token_expira = @expira, ultima_atualizacao = GETDATE()
            WHERE id = @id AND (email_confirmado = 0 OR email_confirmado IS NULL)
          `);

        try {
          await enviarEmailConfirmacao(email, usuario.nome, token);
        } catch (err) {
          logger.error(`Erro reenviando email de confirmação: ${err.message}`);
        }
      }
    }

    return res.status(200).json({ mensagem: MENSAGEM_REENVIO_NEUTRA });
  } catch (error) {
    logger.error(`reenviarConfirmacao: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro interno do servidor' });
  }
};

const confirmarEmail = async (req, res) => {
  try {
    const { token } = req.params;
    if (!token) {
      return res.status(400).send(
        renderPaginaStatus({
          tipo: 'erro',
          titulo: 'Link incompleto',
          mensagem: 'O link de confirmação está incompleto. Abra o link do e-mail novamente ou peça um novo na tela de login.',
          acoes: [{ texto: 'Ir para o login', href: '/login', primaria: true }],
        })
      );
    }

    const tokenHash = hashToken(token);
    const pool = await poolPromise;
    const result = await pool
      .request()
      .input('token', sql.VarChar, tokenHash)
      .query(
        'SELECT id FROM usuarios WHERE token_confirmacao = @token AND token_expira > GETDATE()'
      );

    if (result.recordset.length === 0) {
      return res.status(400).send(
        renderPaginaStatus({
          tipo: 'erro',
          titulo: 'Link inválido ou expirado',
          mensagem:
            'Este link de confirmação não vale mais. Se você já confirmou a conta, é só entrar. Se não, entre com o seu e-mail e toque em "Reenviar e-mail de confirmação" para receber um novo.',
          acoes: [{ texto: 'Ir para o login', href: '/login', primaria: true }],
        })
      );
    }

    const usuario = result.recordset[0];

    await pool
      .request()
      .input('id', sql.Int, usuario.id)
      .query(`
        UPDATE usuarios
        SET email_confirmado = 1, token_confirmacao = NULL, token_expira = NULL, ultima_atualizacao = GETDATE()
        WHERE id = @id
      `);

    return res.send(
      renderPaginaStatus({
        tipo: 'sucesso',
        titulo: 'E-mail confirmado com sucesso!',
        mensagem: 'Sua conta está ativa. Você já pode fazer login e começar a usar o NutritionLite.',
        acoes: [
          { texto: 'Ir para o login', href: '/login', primaria: true },
          { texto: 'Voltar ao início', href: '/' },
        ],
      })
    );
  } catch (error) {
    logger.error(`Erro confirmarEmail: ${error.message}`);
    return res.status(500).send(
      renderPaginaStatus({
        tipo: 'erro',
        titulo: 'Não foi possível confirmar agora',
        mensagem: 'Ocorreu um erro ao confirmar o seu e-mail. Tente abrir o link novamente em alguns instantes.',
        acoes: [{ texto: 'Ir para o login', href: '/login', primaria: true }],
      })
    );
  }
};

const loginUsuario = async (req, res) => {
  try {
    const { senha } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!email || !senha) {
      return res.status(400).json({ mensagem: 'Email e senha são obrigatórios!' });
    }

    const pool = await poolPromise;
    const result = await pool
      .request()
      .input('email', sql.VarChar, email)
      .query('SELECT * FROM usuarios WHERE email = @email');

    const usuario = result.recordset[0];

    // A senha é conferida SEMPRE (mesmo sem conta, contra um hash falso): o tempo de resposta não entrega se o
    // e-mail existe, e só quem acertou a senha fica sabendo que a conta ainda precisa ser confirmada.
    const senhaValida = await bcrypt.compare(
      String(senha),
      usuario && usuario.senha_hash ? usuario.senha_hash : HASH_FALSO
    );
    if (!usuario || !senhaValida) {
      return res.status(401).json({ mensagem: 'Email ou senha inválidos!' });
    }

    if (usuario.email_confirmado !== 1 && usuario.email_confirmado !== true) {
      return res
        .status(403)
        .json({ mensagem: 'Confirme seu e-mail antes de fazer login.' });
    }

    const token = assinarSessao({ id: usuario.id, email: usuario.email });

    return res.status(200).json({
      mensagem: 'Login realizado com sucesso!',
      token,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
      },
    });
  } catch (error) {
    logger.error(`Erro loginUsuario: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro interno do servidor' });
  }
};

// Deletar usuário e todos os dados relacionados
const deletarUsuario = async (req, res) => {
  let transaction;
  try {
    const usuarioId = req.usuario.id;
    const pool = await poolPromise;

    // Verificar se o usuário existe
    const result = await pool.request()
      .input('id', sql.Int, usuarioId)
      .query('SELECT * FROM usuarios WHERE id = @id');

    if (result.recordset.length === 0) {
      return res.status(404).json({ mensagem: 'Usuário não encontrado.' });
    }

    // Dados dependentes primeiro (evita violação de FK), tudo em uma transação.
    // Tabela inexistente (erro 208) é ignorada; coluna [fich-id] é o esquema legado.
    const passos = [
      {
        query:
          'DELETE FROM fichaAlimentos WHERE ficha_id IN (SELECT id FROM fichaAlimentar WHERE usuario_id = @usuario_id)',
        legado:
          'DELETE FROM fichaAlimentos WHERE [fich-id] IN (SELECT id FROM fichaAlimentar WHERE usuario_id = @usuario_id)',
      },
      { query: 'DELETE FROM fichaAlimentar WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM chatHistorico WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM diarioRefeicoes WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM cardapios WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM fotosPerfil WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM lembretes WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM pesoHistorico WHERE usuario_id = @usuario_id' },
      { query: 'DELETE FROM metasUsuario WHERE usuario_id = @usuario_id' },
    ];

    const executar = (query) =>
      new sql.Request(transaction).input('usuario_id', sql.Int, usuarioId).query(query);

    transaction = new sql.Transaction(pool);
    await transaction.begin();

    for (const passo of passos) {
      try {
        await executar(passo.query);
      } catch (err) {
        if (passo.legado && /Invalid column name/i.test(err.message || '')) {
          await executar(passo.legado);
        } else if (err.number !== 208) {
          throw err;
        }
      }
    }

    await executar('DELETE FROM usuarios WHERE id = @usuario_id');
    await transaction.commit();

    return res.status(200).json({ mensagem: 'Usuário e todos os dados relacionados foram excluídos com sucesso!' });

  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (_) {
        /* transação já encerrada */
      }
    }
    logger.error(`Erro ao deletar usuario: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro ao excluir usuário.' });
  }
};

// Recuperação de senha - solicitar (resposta sempre neutra)
const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ mensagem: 'Email é obrigatório.' });
    }

    const pool = await poolPromise;
    const result = await pool
      .request()
      .input('email', sql.VarChar, email)
      .query('SELECT id, email FROM usuarios WHERE email = @email');

    if (result.recordset.length > 0) {
      const { token, hash } = generateTokenPair();
      const expires = new Date(Date.now() + 3600000);

      await pool
        .request()
        .input('email', sql.VarChar, email)
        .input('token', sql.VarChar, hash)
        .input('expires', sql.DateTime, expires)
        .query(`
          UPDATE usuarios
          SET reset_token = @token, reset_expires = @expires
          WHERE email = @email
        `);

      const resetLink = `${urlBase()}/novasenha?token=${token}`;

      try {
        const { html, text } = renderEmail({
          titulo: 'Redefinição de senha',
          preheader: 'Use o link para criar uma nova senha no NutritionLite.',
          paragrafos: [
            'Você solicitou a redefinição da sua senha no NutritionLite.',
            'Toque no botão abaixo para criar uma nova senha. Este link expira em 1 hora.',
          ],
          botao: { texto: 'Redefinir senha', url: resetLink },
          rodape: 'Se você não solicitou a redefinição, ignore este e-mail: sua senha continua a mesma.',
        });
        await enviarEmail(email, 'Recuperação de senha - NutritionLite', html, text);
      } catch (mailErr) {
        logger.error(`Erro ao enviar email de recuperação: ${mailErr.message}`);
      }
    }

    return res.status(200).json({ mensagem: MENSAGEM_RECUPERACAO_NEUTRA });
  } catch (error) {
    logger.error(`Erro forgotPassword: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro interno ao solicitar recuperação.' });
  }
};

// Recuperação de senha - redefinir
const resetPassword = async (req, res) => {
  try {
    const { token, novaSenha } = req.body;

    if (!token || !novaSenha) {
      return res
        .status(400)
        .json({ mensagem: 'Token e nova senha são obrigatórios.' });
    }

    const pwd = validatePasswordStrength(novaSenha);
    if (!pwd.ok) {
      return res.status(400).json({ mensagem: pwd.mensagem });
    }

    const tokenHash = hashToken(token);
    const pool = await poolPromise;
    const result = await pool
      .request()
      .input('token', sql.VarChar, tokenHash)
      .query(
        'SELECT id FROM usuarios WHERE reset_token = @token AND reset_expires > GETDATE()'
      );

    if (result.recordset.length === 0) {
      return res.status(400).json({ mensagem: 'Token inválido ou expirado.' });
    }

    const usuario = result.recordset[0];
    const senhaHash = await bcrypt.hash(novaSenha, 10);

    await pool
      .request()
      .input('id', sql.Int, usuario.id)
      .input('senha', sql.VarChar, senhaHash)
      .query(`
        UPDATE usuarios
        SET senha_hash = @senha, reset_token = NULL, reset_expires = NULL, ultima_atualizacao = GETDATE()
        WHERE id = @id
      `);

    return res.status(200).json({ mensagem: 'Senha redefinida com sucesso!' });
  } catch (error) {
    logger.error(`Erro resetPassword: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro interno ao redefinir senha.' });
  }
};

const buscarPerfil = async (req, res) => {
  try {
    const userId = req.usuario.id; // ID vindo do token JWT

    const pool = await poolPromise;
    
    // Query com LEFT JOIN para trazer dados do usuário, metas e da ficha alimentar mais recente
    const consultaPerfil = (colunasExtras) => pool.request()
      .input("id", sql.Int, userId)
      .query(`
        SELECT 
          u.nome, 
          u.email,
          u.peso,
          u.altura,
          u.idade,${colunasExtras}
          m.peso_alvo as pesoDesejado,
          m.foco_principal as foco,
          COALESCE(m.objetivo_atual, f.objetivo) as objetivo,
          f.total_kcal,
          f.total_proteina,
          f.total_carboidratos,
          f.total_gordura,
          f.total_fibra,
          f.data_criacao as ficha_data_criacao
        FROM usuarios u
        LEFT JOIN metasUsuario m ON u.id = m.usuario_id
        LEFT JOIN (
          SELECT 
            usuario_id,
            objetivo,
            total_kcal,
            total_proteina,
            total_carboidratos,
            total_gordura,
            total_fibra,
            data_criacao,
            ROW_NUMBER() OVER (PARTITION BY usuario_id ORDER BY data_criacao DESC, id DESC) as rn
          FROM fichaAlimentar
        ) f ON u.id = f.usuario_id AND f.rn = 1
        WHERE u.id = @id
      `);

    let result;
    try {
      result = await consultaPerfil(` u.sexo, u.nivel_atividade,`);
    } catch (errColuna) {
      if (!(errColuna && errColuna.number === 207)) throw errColuna;
      result = await consultaPerfil(''); // migration 007 ainda não aplicada
    }

    // Se o usuário não existir na tabela (algo raro se o token é válido, mas possível)
    if (result.recordset.length === 0) {
      return res.status(404).json({ mensagem: "Perfil não encontrado." });
    }

    // Retorna o primeiro registro encontrado
    res.json(result.recordset[0]);
    
  } catch (err) {
    console.error("Erro ao buscar perfil:", err);
    res.status(500).json({ mensagem: "Erro interno do servidor." });
  }
};

const buscarDadosDashboard = async (req, res) => {
  try {
    const userId = req.usuario.id;
    const pool = await poolPromise;
    const result = await pool.request() 
      .input("id", sql.Int, userId)
      .query(`
        SELECT 
          nome, email
        FROM usuarios
        WHERE id = @id
      `); 
    if (result.recordset.length === 0) {
      return res.status(404).json({ mensagem: "Dados do dashboard não encontrados." });
    } else {
      return res.status(200).json(result.recordset[0]);
    }
  } catch (err) {
    console.error("Erro ao buscar dados do dashboard:", err);
    res.status(500).json({ mensagem: "Erro interno do servidor." });
  }
}
 
/**
 * Campo numérico opcional vindo de formulário: vazio → null; número → Number;
 * qualquer outra coisa → undefined (inválido). O front envia '' quando o campo fica em branco.
 */
const numeroOpcional = (valor) => {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  const n = Number(String(valor).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Faixas aceitas no perfil. Menores usam com um responsável (termos), por isso a idade começa em 13. */
const FAIXAS = Object.freeze({ peso: [30, 300], altura: [100, 250], idade: [13, 100] });
const foraDaFaixa = (valor, [min, max]) => valor !== null && (valor < min || valor > max);

const atualizarPerfil = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const nome = typeof req.body.nome === 'string' ? req.body.nome.trim() : '';
    const peso = numeroOpcional(req.body.peso);
    const altura = numeroOpcional(req.body.altura);
    const idade = numeroOpcional(req.body.idade);
    const sexoInformado = typeof req.body.sexo === 'string' ? req.body.sexo.trim().toUpperCase() : '';
    const atividadeInformada = typeof req.body.nivel_atividade === 'string' ? req.body.nivel_atividade.trim().toLowerCase() : '';

    if (!nome || nome.length > 120) {
      return res.status(400).json({ mensagem: 'Informe um nome válido (até 120 caracteres).' });
    }
    if (peso === undefined || altura === undefined || idade === undefined) {
      return res.status(400).json({ mensagem: 'Peso, altura e idade devem ser números válidos.' });
    }
    if (foraDaFaixa(peso, FAIXAS.peso) || foraDaFaixa(altura, FAIXAS.altura) || foraDaFaixa(idade, FAIXAS.idade)) {
      return res.status(400).json({
        mensagem: 'Valor fora do intervalo. Use peso de 30 a 300 kg, altura de 100 a 250 cm e idade de 13 a 100 anos.',
      });
    }

    if (sexoInformado && !['M', 'F'].includes(sexoInformado)) {
      return res.status(400).json({ mensagem: 'Sexo inválido. Use M ou F.' });
    }
    if (atividadeInformada && !NIVEIS_ATIVIDADE.includes(atividadeInformada)) {
      return res.status(400).json({ mensagem: `Nível de atividade inválido. Use: ${NIVEIS_ATIVIDADE.join(', ')}.` });
    }

    const pool = await poolPromise;
    const pedido = () => pool.request()
      .input('id', sql.Int, usuarioId)
      .input('nome', sql.VarChar, nome)
      .input('peso', sql.Decimal(5,2), peso)
      .input('altura', sql.Int, altura === null ? null : Math.round(altura))
      .input('idade', sql.Int, idade === null ? null : Math.round(idade));

    try {
      // sexo e nível de atividade só são gravados quando o formulário os envia (campos ausentes ficam como estão)
      const enviouSexo = Object.hasOwn(req.body, 'sexo');
      const enviouAtividade = Object.hasOwn(req.body, 'nivel_atividade');
      const extras = [enviouSexo ? ', sexo = @sexo' : '', enviouAtividade ? ', nivel_atividade = @atividade' : ''].join('');
      const req1 = pedido();
      if (enviouSexo) req1.input('sexo', sql.Char, sexoInformado || null);
      if (enviouAtividade) req1.input('atividade', sql.VarChar, atividadeInformada || null);
      await req1.query(`UPDATE usuarios SET nome = @nome, peso = @peso, altura = @altura, idade = @idade${extras}, ultima_atualizacao = GETDATE() WHERE id = @id`);
    } catch (err) {
      // Colunas novas ainda não existem (migration 007 pendente): salva o que já era suportado.
      if (!(err && (err.number === 207))) throw err;
      await pedido().query(`UPDATE usuarios SET nome = @nome, peso = @peso, altura = @altura, idade = @idade, ultima_atualizacao = GETDATE() WHERE id = @id`);
    }

    // Histórico de peso (uma linha por dia) para o gráfico do dashboard; falha aqui nunca derruba o salvamento.
    if (peso !== null) {
      try {
        await pool.request()
          .input('id', sql.Int, usuarioId)
          .input('peso', sql.Decimal(5,2), peso)
          .query(`
            MERGE pesoHistorico AS alvo
            USING (SELECT @id AS usuario_id, CAST(DATEADD(HOUR, -3, SYSUTCDATETIME()) AS DATE) AS data) AS origem
              ON alvo.usuario_id = origem.usuario_id AND alvo.data = origem.data
            WHEN MATCHED THEN UPDATE SET peso = @peso
            WHEN NOT MATCHED THEN INSERT (usuario_id, data, peso) VALUES (@id, origem.data, @peso);
          `);
      } catch (errPeso) {
        if (!(errPeso && (errPeso.number === 207 || errPeso.number === 208))) logger.warn(`pesoHistorico: ${errPeso.message}`);
      }
    }

    res.status(200).json({ mensagem: 'Informações pessoais atualizadas!' });
  } catch (error) {
    console.error('Erro ao atualizar perfil:', error);
    res.status(500).json({ mensagem: 'Erro ao atualizar informações pessoais.' });
  }
};

const atualizarMetas = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const pesoAlvo = numeroOpcional(req.body.peso_alvo);
    const foco = typeof req.body.foco_principal === 'string' ? req.body.foco_principal.trim() : '';

    if (pesoAlvo === undefined || foraDaFaixa(pesoAlvo, FAIXAS.peso)) {
      return res.status(400).json({ mensagem: 'O peso alvo deve ficar entre 30 e 300 kg.' });
    }

    const pool = await poolPromise;
    // Upsert metasUsuario
    await pool.request()
      .input('usuario_id', sql.Int, usuarioId)
      .input('peso_alvo', sql.Decimal(5,2), pesoAlvo)
      .input('foco_principal', sql.VarChar, foco || null)
      .query(`
        IF EXISTS (SELECT 1 FROM metasUsuario WHERE usuario_id = @usuario_id)
          UPDATE metasUsuario SET peso_alvo = @peso_alvo, foco_principal = @foco_principal, data_atualizacao = GETDATE()
          WHERE usuario_id = @usuario_id
        ELSE
          INSERT INTO metasUsuario (usuario_id, peso_alvo, foco_principal) VALUES (@usuario_id, @peso_alvo, @foco_principal)
      `);
    res.status(200).json({ mensagem: 'Metas atualizadas!' });
  } catch (error) {
    console.error('Erro ao atualizar metas do usuário:', error);
    res.status(500).json({ mensagem: 'Erro ao atualizar metas.' });
  }
};
 
/**
 * Exportação dos dados pessoais (LGPD art. 18, portabilidade): tudo que o sistema guarda sobre o usuário,
 * em JSON. Nunca inclui senha nem tokens. Tabelas opcionais ausentes (208) viram lista vazia.
 */
const exportarDados = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const pool = await poolPromise;
    const consulta = async (query, padrao = []) => {
      try {
        return (await pool.request().input('id', sql.Int, usuarioId).query(query)).recordset;
      } catch (err) {
        if (err && (err.number === 207 || err.number === 208)) return padrao;
        throw err;
      }
    };

    // sexo e nível de atividade existem só depois da migration 007: sem elas, exporta o que há
    let [usuario] = await consulta('SELECT id, nome, email, peso, altura, idade, sexo, nivel_atividade, data_cadastro FROM usuarios WHERE id = @id');
    if (!usuario) [usuario] = await consulta('SELECT id, nome, email, peso, altura, idade FROM usuarios WHERE id = @id');
    if (!usuario) return res.status(404).json({ mensagem: 'Usuário não encontrado.' });

    // alimentos de cada ficha (a coluna de ligação já se chamou [fich-id])
    let fichaAlimentos = await consulta('SELECT fa.* FROM fichaAlimentos fa JOIN fichaAlimentar f ON f.id = fa.ficha_id WHERE f.usuario_id = @id ORDER BY fa.ficha_id, fa.id');
    if (!fichaAlimentos.length) {
      fichaAlimentos = await consulta('SELECT fa.* FROM fichaAlimentos fa JOIN fichaAlimentar f ON f.id = fa.[fich-id] WHERE f.usuario_id = @id');
    }

    const dados = {
      exportado_em: new Date().toISOString(),
      usuario,
      metas: await consulta('SELECT * FROM metasUsuario WHERE usuario_id = @id'),
      fichas: await consulta('SELECT * FROM fichaAlimentar WHERE usuario_id = @id ORDER BY data_criacao DESC, id DESC'),
      fichas_alimentos: fichaAlimentos,
      diario: await consulta('SELECT * FROM diarioRefeicoes WHERE usuario_id = @id ORDER BY data DESC, id'),
      cardapios: await consulta('SELECT id, orcamento, conteudo, criado_em FROM cardapios WHERE usuario_id = @id ORDER BY id DESC'),
      conversas: await consulta('SELECT * FROM chatHistorico WHERE usuario_id = @id ORDER BY id'),
      historico_peso: await consulta('SELECT CONVERT(VARCHAR(10), data, 23) AS data, peso FROM pesoHistorico WHERE usuario_id = @id ORDER BY data'),
      agua: await consulta('SELECT CONVERT(VARCHAR(10), data, 23) AS data, copos FROM diarioAgua WHERE usuario_id = @id ORDER BY data'),
      refeicoes_salvas: await consulta('SELECT nome, itens, criado_em FROM refeicoesSalvas WHERE usuario_id = @id ORDER BY id'),
      preferencias_alimentares: (await consulta('SELECT restricoes, alergias, nao_gosto, refeicoes_dia, cintura_cm, atualizado_em FROM perfilNutricional WHERE usuario_id = @id'))[0] || null,
      lembretes: await consulta('SELECT horarios, ativo, criado_em FROM lembretes WHERE usuario_id = @id'),
      foto_perfil: (await consulta('SELECT tipo, atualizado_em, DATALENGTH(dados) AS bytes FROM fotosPerfil WHERE usuario_id = @id'))[0] || null,
    };

    res.set('Content-Disposition', 'attachment; filename="meus-dados-nutritionlite.json"');
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(dados);
  } catch (error) {
    logger.error(`Erro ao exportar dados: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro ao exportar seus dados.' });
  }
};

/**
 * Sessão deslizante: quem está usando o app recebe um token novo (mais 1 h) antes de o atual vencer.
 * Só renova token ainda válido (o authMiddleware já garantiu) e que pertença a um usuário que ainda existe.
 */
const renovarSessao = async (req, res) => {
  try {
    // Teto: depois de SESSAO_MAX_DIAS do login original, a pessoa entra de novo (token roubado não vive para sempre).
    if (!podeRenovar(req.usuario)) {
      return res.status(401).json({ mensagem: 'Sessão expirada. Entre novamente.' });
    }

    const pool = await poolPromise;
    const r = await pool.request().input('id', sql.Int, req.usuario.id).query('SELECT id, email FROM usuarios WHERE id = @id');
    const usuario = r.recordset && r.recordset[0];
    if (!usuario) return res.status(401).json({ mensagem: 'Sessão inválida.' });

    const token = assinarSessao({ id: usuario.id, email: usuario.email }, loginOriginal(req.usuario));
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ token });
  } catch (error) {
    logger.error(`Erro ao renovar sessão: ${error.message}`);
    return res.status(500).json({ mensagem: 'Erro ao renovar a sessão.' });
  }
};

module.exports = {
    cadastrarUsuario,
    confirmarEmail,
    reenviarConfirmacao,
    loginUsuario,
    deletarUsuario,
    forgotPassword,
    resetPassword,
    buscarPerfil,
    buscarDadosDashboard,
    atualizarPerfil,
    atualizarMetas,
    exportarDados,
    renovarSessao
};