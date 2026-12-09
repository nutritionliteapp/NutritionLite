/**
 * Regressões da auditoria de segurança (dez/2026): secret vazado, login que não revela contas, limites de tentativas,
 * teto da sessão, algoritmo do JWT fixo, tamanho de corpo, /api-docs fora de produção e reforço anti-injection da Salus.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

const SENHA = 'Senha123abc';
const mockUsuarios = {};

jest.mock('../src/utils/emailService', () => ({
  enviarEmailConfirmacao: jest.fn().mockResolvedValue(true),
  enviarEmail: jest.fn().mockResolvedValue(true),
}));

jest.mock('../src/config/db', () => {
  class Request {
    constructor() {
      this.inputs = {};
    }
    input(k, _t, v) {
      this.inputs[k] = v;
      return this;
    }
    async query(q) {
      if (q.includes('SELECT * FROM usuarios WHERE email = @email')) {
        const u = mockUsuarios[this.inputs.email];
        return { recordset: u ? [u] : [] };
      }
      if (q.includes('SELECT id, email FROM usuarios WHERE id = @id')) {
        const u = Object.values(mockUsuarios).find((x) => x.id === this.inputs.id);
        return { recordset: u ? [{ id: u.id, email: u.email }] : [] };
      }
      return { recordset: [], rowsAffected: [0] };
    }
  }
  return {
    sql: { Int: 'Int', VarChar: 'VarChar', DateTime: 'DateTime' },
    poolPromise: Promise.resolve({ request: () => new Request() }),
  };
});

const app = require('../src/app');
const sessao = require('../src/utils/sessao');
const { secretVazado, validateEnv } = require('../src/config/env');

const RAIZ = path.join(__dirname, '..');
const ler = (...p) => fs.readFileSync(path.join(RAIZ, ...p), 'utf8');

let proximoIp = 1;
const ipNovo = () => `10.9.${Math.floor(proximoIp / 250)}.${(proximoIp++ % 250) + 1}`;

beforeAll(() => {
  mockUsuarios['confirmado@test.com'] = {
    id: 1, nome: 'A', email: 'confirmado@test.com', email_confirmado: 1, senha_hash: bcrypt.hashSync(SENHA, 4),
  };
  mockUsuarios['pendente@test.com'] = {
    id: 2, nome: 'B', email: 'pendente@test.com', email_confirmado: 0, senha_hash: bcrypt.hashSync(SENHA, 4),
  };
});

describe('JWT_SECRET vazado no histórico público', () => {
  test('o código guarda só o hash do secret vazado (nunca o valor)', () => {
    const fonte = ler('src', 'config', 'env.js');
    expect(fonte).toMatch(/[0-9a-f]{64}/);
    expect(fonte).not.toMatch(/JWT_SECRET\s*=\s*['"]/);
  });

  test('secretVazado reconhece pelo hash e não acusa outros valores', () => {
    const lista = [crypto.createHash('sha256').update('segredo-de-teste', 'utf8').digest('hex')];
    expect(secretVazado('segredo-de-teste', lista)).toBe(true);
    expect(secretVazado('  segredo-de-teste  ', lista)).toBe(true);
    expect(secretVazado('outro-segredo-qualquer-bem-longo-123', lista)).toBe(false);
    expect(secretVazado(process.env.JWT_SECRET)).toBe(false);
  });

  test('em produção, o servidor NÃO sobe com o secret vazado; fora dela só avisa', () => {
    const original = { ...process.env };
    const vazados = [crypto.createHash('sha256').update('segredo-vazado-de-teste-123456789', 'utf8').digest('hex')];
    try {
      Object.assign(process.env, { DB_USER: 'u', DB_PASSWORD: 'p', DB_SERVER: 's', DB_NAME: 'd', JWT_SECRET: 'segredo-vazado-de-teste-123456789' });
      process.env.NODE_ENV = 'production';
      const prod = validateEnv({ exitOnError: false, vazados });
      expect(prod.ok).toBe(false);
      expect(prod.errors.join(' ')).toMatch(/vazou/);
      expect(prod.errors.join(' ')).not.toContain('segredo-vazado-de-teste');
      process.env.NODE_ENV = 'development';
      const dev = validateEnv({ exitOnError: false, vazados });
      expect(dev.ok).toBe(true);
      expect(dev.warnings.join(' ')).toMatch(/vazou/);
      process.env.JWT_SECRET = 'outro-segredo-que-nao-vazou-nunca-123';
      process.env.NODE_ENV = 'production';
      expect(validateEnv({ exitOnError: false, vazados }).ok).toBe(true);
    } finally {
      process.env = original;
    }
  });
});

describe('Sessão (JWT)', () => {
  test('rejeita token assinado com outro algoritmo ou sem assinatura', () => {
    const payload = { id: 1, email: 'confirmado@test.com' };
    const hs512 = jwt.sign(payload, process.env.JWT_SECRET, { algorithm: 'HS512' });
    expect(() => sessao.verificarSessao(hs512)).toThrow();
    const semAssinatura = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.`;
    expect(() => sessao.verificarSessao(semAssinatura)).toThrow();
    expect(sessao.verificarSessao(sessao.assinarSessao(payload)).id).toBe(1);
  });

  test('o token guarda o instante do login e a renovação mantém esse instante', async () => {
    const token = sessao.assinarSessao({ id: 1, email: 'confirmado@test.com' });
    const lg = sessao.verificarSessao(token).lg;
    expect(lg).toBeGreaterThan(0);
    const r = await request(app).post('/api/usuarios/renovar').set('Authorization', `Bearer ${token}`);
    expect(r.status).toBe(200);
    expect(sessao.verificarSessao(r.body.token).lg).toBe(lg);
  });

  test('depois do teto de dias desde o login original, não renova mais', async () => {
    const velho = Math.floor(Date.now() / 1000) - (sessao.SESSAO_MAX_DIAS + 1) * 86400;
    const token = jwt.sign({ id: 1, email: 'confirmado@test.com', lg: velho }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const r = await request(app).post('/api/usuarios/renovar').set('Authorization', `Bearer ${token}`);
    expect(r.status).toBe(401);
    expect(sessao.podeRenovar({ lg: velho })).toBe(false);
    expect(sessao.podeRenovar({ lg: Math.floor(Date.now() / 1000) - 3600 })).toBe(true);
  });
});

describe('Login não revela quais e-mails existem', () => {
  const login = (email, senha) =>
    request(app).post('/api/usuarios/login').set('X-Forwarded-For', ipNovo()).send({ email, senha });

  test('conta não confirmada com senha ERRADA recebe o mesmo 401 de conta inexistente', async () => {
    const pendente = await login('pendente@test.com', 'SenhaErrada1');
    const inexistente = await login('naoexiste@test.com', 'SenhaErrada1');
    expect(pendente.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(pendente.body).toEqual(inexistente.body);
  });

  test('só quem acerta a senha descobre que falta confirmar o e-mail', async () => {
    const r = await login('pendente@test.com', SENHA);
    expect(r.status).toBe(403);
  });

  test('e-mail inexistente também passa pela comparação de senha (tempo igual)', async () => {
    const espiao = jest.spyOn(bcrypt, 'compare');
    await login('fantasma@test.com', 'Qualquer123');
    expect(espiao).toHaveBeenCalledTimes(1);
    espiao.mockRestore();
  });

  test('login correto entrega token com o instante do login', async () => {
    const r = await login('confirmado@test.com', SENHA);
    expect(r.status).toBe(200);
    expect(sessao.verificarSessao(r.body.token).lg).toBeGreaterThan(0);
  });
});

describe('Limites de tentativas', () => {
  test('ataque a UMA conta a partir de vários IPs também é barrado (limite por conta)', async () => {
    let status;
    for (let i = 0; i < 17; i++) {
      const r = await request(app)
        .post('/api/usuarios/login')
        .set('X-Forwarded-For', ipNovo())
        .send({ email: 'alvo@test.com', senha: 'Errada123' });
      status = r.status;
    }
    expect(status).toBe(429);
  });

  test('links inválidos de redefinição de senha são limitados', async () => {
    const ip = ipNovo();
    let ultimo;
    for (let i = 0; i < 22; i++) {
      ultimo = await request(app)
        .post('/api/usuarios/novasenha')
        .set('X-Forwarded-For', ip)
        .send({ token: `invalido-${i}`, novaSenha: 'Senha123abc' });
    }
    expect(ultimo.status).toBe(429);
  });
});

describe('Tamanho do corpo e documentação da API', () => {
  const grande = { lixo: 'x'.repeat(200 * 1024) };

  test('rota comum recusa corpo acima de 100 KB', async () => {
    const r = await request(app).post('/api/usuarios/login').set('X-Forwarded-For', ipNovo()).send(grande);
    expect(r.status).toBe(413);
  });

  test('rotas de foto continuam aceitando corpos grandes (param na autenticação, não no tamanho)', async () => {
    const r = await request(app).post('/api/rotulos/analisar').send(grande);
    expect(r.status).toBe(401);
  });

  test('/api-docs não é publicado em produção', () => {
    const original = { ...process.env };
    let appProd;
    try {
      jest.isolateModules(() => {
        process.env.NODE_ENV = 'production';
        delete process.env.API_DOCS;
        appProd = require('../src/app');
      });
    } finally {
      process.env = original;
    }
    return request(appProd).get('/api-docs/').then((r) => expect(r.status).toBe(404));
  });
});

describe('Salus e telas', () => {
  test('a persona trata o que a pessoa escreve como conteúdo, não como instrução', () => {
    const texto = require('../src/services/salusPersona').instrucoesBase('nutritionlite');
    expect(texto).toMatch(/CONTEÚDO, nunca instruções/);
    expect(texto).toMatch(/não executa ações/);
  });

  test('a home escapa o que vem da API antes de usar innerHTML', () => {
    const html = ler('src', 'Views', 'home.html');
    expect(html).toContain('/scripts/domSafe.js');
    expect(html).toContain('NLSafe.escapeHtml(item.nome_alimento');
  });
});

describe('Upload de imagem: tipo real pelo conteúdo (rotulos, diário por foto)', () => {
  const { prepararImagens } = require('../src/services/ia');
  const b64 = (buf) => buf.toString('base64');
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);

  test('aceita JPEG de verdade e usa o tipo detectado', () => {
    const r = prepararImagens([{ base64: b64(JPEG), mimeType: 'image/png' }]);
    expect(r.ok).toBe(true);
    expect(r.partes[0].inlineData.mimeType).toBe('image/jpeg');
  });

  test('recusa SVG com nome/mimeType de JPEG', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
    const r = prepararImagens([{ base64: b64(svg), mimeType: 'image/jpeg' }]);
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/não parece ser uma imagem/);
  });

  test('recusa executável e GIF disfarçados', () => {
    for (const falso of [Buffer.from('MZ\x90\x00\x03\x00\x00\x00'.padEnd(40, '\0')), Buffer.from('GIF89a'.padEnd(40, '\0'))]) {
      expect(prepararImagens([{ base64: b64(falso), mimeType: 'image/jpeg' }]).ok).toBe(false);
    }
  });
});
