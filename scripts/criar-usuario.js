/**
 * Cria uma conta já confirmada, para entrar no NutritionLite sem depender do e-mail de confirmação.
 *   node scripts/criar-usuario.js
 * A senha é digitada por você (não aparece na tela) e só o hash bcrypt vai para o banco.
 * Atenção: grava no banco configurado no .env. Se o e-mail já existir, nada é alterado.
 */
require('dotenv').config({ quiet: true });
const readline = require('readline');
const bcrypt = require('bcrypt');
const { sql, poolPromise } = require('../src/config/db');
const { normalizeEmail, validatePasswordStrength } = require('../src/utils/security');

let esconder = false;
const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
const escrever = terminal._writeToOutput.bind(terminal);
terminal._writeToOutput = (texto) => { if (!esconder) escrever(texto); };
const linhas = terminal[Symbol.asyncIterator]();

async function perguntar(texto, segredo) {
  process.stdout.write(texto);
  esconder = Boolean(segredo);
  const { value } = await linhas.next();
  esconder = false;
  if (segredo) process.stdout.write('\n');
  return String(value || '');
}

async function main() {
  console.log(`Banco: ${process.env.DB_NAME} em ${process.env.DB_SERVER}`);
  const nome = (await perguntar('Seu nome: ')).trim().slice(0, 120);
  const email = normalizeEmail(await perguntar('E-mail para entrar: '));
  const senha = await perguntar('Senha (8 ou mais, com letras e números; não aparece): ', true);
  const repetida = await perguntar('Repita a senha: ', true);

  if (!nome) throw new Error('O nome é obrigatório.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
  const forca = validatePasswordStrength(senha);
  if (!forca.ok) throw new Error(forca.mensagem);
  if (senha !== repetida) throw new Error('As duas senhas são diferentes.');

  console.log('Conectando (o banco pode levar até 1 minuto para acordar)...');
  const pool = await poolPromise;
  const existe = await pool.request().input('email', sql.VarChar, email).query('SELECT id FROM usuarios WHERE email = @email');
  if (existe.recordset.length) throw new Error('Já existe uma conta com esse e-mail. Nada foi alterado.');

  await pool
    .request()
    .input('nome', sql.VarChar, nome)
    .input('email', sql.VarChar, email)
    .input('senha', sql.VarChar, await bcrypt.hash(senha, 10))
    .query(`
      INSERT INTO usuarios (nome, email, senha_hash, data_cadastro, ultima_atualizacao, email_confirmado)
      VALUES (@nome, @email, @senha, GETDATE(), GETDATE(), 1)
    `);
  console.log('Pronto! Entre em http://localhost:3000/login com esse e-mail e essa senha.');
}

main()
  .then(() => process.exit(0))
  .catch((erro) => {
    console.error('Não foi possível criar a conta: ' + erro.message);
    process.exit(1);
  });
