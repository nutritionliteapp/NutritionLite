/**
 * "Reportar problema": POST /api/relatos e a página /reportar.
 * O envio de e-mail é simulado; aqui se confere o que seria enviado, para quem e com que proteções.
 */
const request = require('supertest');

process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

jest.mock('../src/utils/emailService', () => ({
  enviarEmail: jest.fn().mockResolvedValue({ messageId: 'x' }),
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
}));
jest.mock('../src/config/db', () => ({
  sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime' },
  poolPromise: Promise.resolve({ request: () => ({ input() { return this; }, query: async () => ({ recordset: [] }) }) }),
}));

const app = require('../src/app');
const { enviarEmail } = require('../src/utils/emailService');
const { assinarSessao } = require('../src/utils/sessao');
const { emailSuporte, PADRAO } = require('../src/config/suporte');

let ipN = 1;
const ip = () => `10.8.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
const enviar = (corpo, { token, ipFixo } = {}) => {
  const r = request(app).post('/api/relatos').set('X-Forwarded-For', ipFixo || ip());
  if (token) r.set('Authorization', `Bearer ${token}`);
  return r.send(corpo);
};
const valido = { tipo: 'bug', mensagem: 'O botão de salvar a ficha não responde no celular.' };

beforeEach(() => { enviarEmail.mockClear(); enviarEmail.mockResolvedValue({ messageId: 'x' }); delete process.env.SUPORTE_EMAIL; });

describe('POST /api/relatos', () => {
  test('visitante com e-mail: 202, vai para o suporte e a resposta é para o e-mail dele', async () => {
    const r = await enviar({ ...valido, email: 'Maria@Exemplo.com', pagina: '/diario' });
    expect(r.status).toBe(202);
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    const [para, assunto, html, texto, opcoes] = enviarEmail.mock.calls[0];
    expect(para).toBe(PADRAO);
    expect(assunto).toMatch(/^\[Relato\] Algo não funciona: O botão de salvar/);
    expect(html).toContain('/diario');
    expect(texto).toContain('visitante');
    expect(opcoes).toEqual({ replyTo: 'Maria@Exemplo.com' });
  });

  test('logado: responde para o e-mail da conta e identifica a conta, sem pedir e-mail', async () => {
    const token = assinarSessao({ id: 42, email: 'ana@exemplo.com' });
    const r = await enviar(valido, { token });
    expect(r.status).toBe(202);
    const [, , , texto, opcoes] = enviarEmail.mock.calls[0];
    expect(opcoes).toEqual({ replyTo: 'ana@exemplo.com' });
    expect(texto).toContain('#42');
  });

  test('visitante sem e-mail também pode relatar (ex.: não consegue entrar)', async () => {
    const r = await enviar({ tipo: 'login', mensagem: 'Não chega o e-mail de confirmação de cadastro.' });
    expect(r.status).toBe(202);
    expect(enviarEmail.mock.calls[0][4]).toEqual({});
    expect(enviarEmail.mock.calls[0][3]).toContain('sem e-mail para resposta');
  });

  test('o e-mail de destino vem de SUPORTE_EMAIL quando definido e válido', async () => {
    process.env.SUPORTE_EMAIL = 'suporte@nutritionlite.com.br';
    expect(emailSuporte()).toBe('suporte@nutritionlite.com.br');
    await enviar(valido);
    expect(enviarEmail.mock.calls[0][0]).toBe('suporte@nutritionlite.com.br');
    process.env.SUPORTE_EMAIL = 'isto nao e email';
    expect(emailSuporte()).toBe(PADRAO);
  });

  test.each([
    ['tipo inexistente', { ...valido, tipo: 'hack' }],
    ['sem tipo', { mensagem: valido.mensagem }],
    ['mensagem curta', { ...valido, mensagem: 'curta' }],
    ['mensagem enorme', { ...valido, mensagem: 'x'.repeat(2001) }],
    ['e-mail inválido', { ...valido, email: 'nao-e-email' }],
    ['e-mail com cabeçalho extra', { ...valido, email: 'a@b.com\r\nBcc: x@y.com' }],
  ])('recusa com 400: %s', async (_nome, corpo) => {
    const r = await enviar(corpo);
    expect(r.status).toBe(400);
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  test('campo-isca preenchido (robô): responde 202 mas não envia nada', async () => {
    const r = await enviar({ ...valido, site: 'http://spam.exemplo' });
    expect(r.status).toBe(202);
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  test('quebras de linha no texto não viram cabeçalhos do e-mail (assunto de uma linha só)', async () => {
    await enviar({ ...valido, mensagem: 'Linha 1\r\nBcc: alvo@exemplo.com\r\nSubject: outra coisa' });
    const assunto = enviarEmail.mock.calls[0][1];
    expect(assunto).not.toMatch(/[\r\n]/);
    expect(assunto.length).toBeLessThan(120);
  });

  test('o que a pessoa escreve é escapado no HTML do e-mail', async () => {
    await enviar({ ...valido, mensagem: '<script>alert(1)</script> <img src=x onerror=alert(2)> não carrega' });
    const html = enviarEmail.mock.calls[0][2];
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
  });

  test('página só aceita caminho do próprio site (URL de fora é ignorada)', async () => {
    await enviar({ ...valido, pagina: 'https://malicioso.exemplo/phishing' });
    expect(enviarEmail.mock.calls[0][3]).toContain('não informada');
    expect(enviarEmail.mock.calls[0][2]).not.toContain('malicioso');
  });

  test('falha no envio: 503 com mensagem útil e sem vazar detalhes internos', async () => {
    enviarEmail.mockRejectedValueOnce(new Error('SMTP senha=segredo123 falhou'));
    const r = await enviar(valido);
    expect(r.status).toBe(503);
    expect(r.body.mensagem).toContain(PADRAO);
    expect(JSON.stringify(r.body)).not.toContain('segredo123');
  });

  test('limite de 5 relatos por hora por IP: o sexto é barrado', async () => {
    const meuIp = ip();
    let ultimo;
    for (let i = 0; i < 6; i++) ultimo = await enviar(valido, { ipFixo: meuIp });
    expect(ultimo.status).toBe(429);
    expect(enviarEmail).toHaveBeenCalledTimes(5);
  });

  test('token inválido é tratado como visitante (não derruba o envio)', async () => {
    const r = await enviar(valido, { token: 'lixo.lixo.lixo' });
    expect(r.status).toBe(202);
    expect(enviarEmail.mock.calls[0][3]).toContain('visitante');
  });
});

describe('Página /reportar', () => {
  test('responde 200, sem marcadores soltos e com o e-mail de suporte configurado', async () => {
    process.env.SUPORTE_EMAIL = 'suporte@nutritionlite.com.br';
    const r = await request(app).get('/reportar');
    expect(r.status).toBe(200);
    expect(r.text).not.toMatch(/__[A-Z_]+__/);
    expect(r.text).toContain('mailto:suporte@nutritionlite.com.br');
    expect(r.text).toContain('name="site"'); // campo-isca
    expect(r.text).toContain('/scripts/reportar.js');
  });

  test('o endereço de suporte nas páginas públicas também vem da configuração', async () => {
    process.env.SUPORTE_EMAIL = 'suporte@nutritionlite.com.br';
    for (const rota of ['/', '/privacidade', '/termos']) {
      const r = await request(app).get(rota);
      expect(r.text).toContain('suporte@nutritionlite.com.br');
      expect(r.text).not.toContain('nutritionliteapp@gmail.com');
    }
  });

  test('há como chegar nela: menu lateral, perfil, landing e login', () => {
    const fs = require('fs'); const path = require('path');
    const ler = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
    expect(ler('public/scripts/sidebar.js')).toContain('/reportar?de=');
    expect(ler('src/Views/perfil.html')).toContain('/reportar');
    expect(ler('src/Views/landing.html')).toContain('/reportar');
    expect(ler('src/Views/login.html')).toContain('/reportar');
    for (const f of ['home', 'diario', 'dashboard', 'cardapio', 'rotulos', 'minhas-fichas']) {
      expect(ler('src/Views/' + f + '.html')).toContain('/reportar?de=/' + f);
    }
  });

  test('a política de privacidade menciona os relatos de problema', () => {
    const fs = require('fs'); const path = require('path');
    expect(fs.readFileSync(path.join(__dirname, '..', 'src/Views/privacidade.html'), 'utf8')).toContain('Relatos de problema');
  });
});
