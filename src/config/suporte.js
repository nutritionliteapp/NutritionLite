/**
 * E-mail que recebe os relatos de problema e os pedidos de contato.
 * Hoje é o e-mail do projeto; quando o domínio próprio tiver o endereço de suporte (ex.: suporte@seudominio.com.br),
 * basta definir SUPORTE_EMAIL no ambiente. Nenhum outro arquivo guarda o endereço.
 */
const PADRAO = 'nutritionliteapp@gmail.com';
const FORMATO = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

function emailSuporte() {
  const valor = String(process.env.SUPORTE_EMAIL || '').trim();
  return FORMATO.test(valor) ? valor : PADRAO;
}

module.exports = { emailSuporte, PADRAO, FORMATO };
