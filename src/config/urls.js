/**
 * Endereço público do site: UM lugar só. Para trocar de domínio (ex.: sair do endereço temporário da hospedagem), basta mudar
 * a variável de ambiente; nenhum arquivo do código guarda o endereço.
 *
 * Precedência (a mesma que o e-mail de confirmação já usava): BASE_URL, APP_URL, PUBLIC_URL.
 * Sem nenhuma, vale o endereço de desenvolvimento.
 */
const PADRAO_DEV = 'http://localhost:3000';

const semBarraFinal = (v) => String(v || '').trim().replace(/\/+$/, '');

function urlBase() {
  for (const nome of ['BASE_URL', 'APP_URL', 'PUBLIC_URL']) {
    const valor = semBarraFinal(process.env[nome]);
    if (valor) return valor;
  }
  return PADRAO_DEV;
}

module.exports = { urlBase, PADRAO_DEV };
