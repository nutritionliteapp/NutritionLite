/**
 * Cópia isolada do NutritionLite para testar à vontade: o código de verdade (rotas e telas) com um banco
 * FALSO na memória. Não lê o .env, não fala com o Azure, não manda e-mail e não chama a IA.
 *   node scripts/servidor-teste.js      -> portas 3105 a 3108
 * Os usuários de teste ficam em scripts/usuario-teste.json (criado na primeira vez, fora do git).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');

const RAIZ = path.join(__dirname, '..');
const NAO_SIMULADAS = path.join(require('os').tmpdir(), 'nl-teste-nao-simulado.log');

/* ---------- usuários de teste ---------- */
const ARQ_USUARIOS = path.join(__dirname, 'usuario-teste.json');
if (!fs.existsSync(ARQ_USUARIOS)) {
  const senha = () => 'Nl' + crypto.randomBytes(9).toString('base64url') + '7a';
  fs.writeFileSync(ARQ_USUARIOS, JSON.stringify({
    aviso: 'Só valem no servidor de teste (banco falso). Não existem no site de verdade.',
    usuarios: ['teste', 'agente1', 'agente2', 'agente3'].map((n) => ({ email: `${n}@exemplo.test`, senha: senha() })),
  }, null, 2));
}
const credenciais = JSON.parse(fs.readFileSync(ARQ_USUARIOS, 'utf8')).usuarios;

/* ---------- ambiente sem segredos reais ---------- */
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.DB_RETRY_WINDOW_MS = '0';
for (const k of ['GEMINI_API_KEY', 'EMAIL_USER', 'EMAIL_PASS', 'EMAIL_HOST', 'SENTRY_DSN', 'GOOGLE_CLIENT_ID', 'FACEBOOK_APP_ID']) delete process.env[k];

const carregar = Module._load;
Module._load = function (pedido, pai, ...resto) {
  if (pedido === 'dotenv') return { config: () => ({}) };
  if (/(^|\/)config\/db$/.test(pedido)) return bancoFalso();
  if (/(^|\/)utils\/emailService$/.test(pedido)) return { enviarEmailConfirmacao: async () => true, enviarEmail: async () => true };
  if (pedido === 'express-rate-limit') {
    const livre = () => (req, res, next) => next();
    livre.rateLimit = livre;
    livre.ipKeyGenerator = (ip) => ip;
    livre.default = livre;
    return livre;
  }
  return carregar.call(this, pedido, pai, ...resto);
};

const bcrypt = require(path.join(RAIZ, 'node_modules', 'bcrypt'));

/* ---------- dados ---------- */
const taco = fs.readFileSync(path.join(RAIZ, 'documents', 'tbltacoNL.csv')).toString('latin1').replace(/\0/g, '')
  .split(/\r?\n/).slice(1).map((l) => l.replace(/^"|"$/g, '').split('\t')).filter((c) => c.length > 17)
  .map((c) => ({ id_alimento: Number(c[0]), nome_alimento: c[1], energia_kcal: c[3], proteina: c[5], lipideos: c[6], carboidratos: c[8], fibra_alimentar: c[9], calcio: c[11], ferro: c[15], sodio: c[16], fonte: 'TACO' }));

const agora = () => new Date();
const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
let seq = 100;
const db = {
  usuarios: credenciais.map((c, i) => ({ id: i + 1, nome: `Pessoa de Teste ${i + 1}`, email: c.email, senha_hash: bcrypt.hashSync(c.senha, 10), email_confirmado: true, peso: null, altura: null, idade: null, sexo: null, nivel_atividade: null })),
  metas: [], fichas: [], itensFicha: [], diario: [], agua: [], salvas: [], cardapios: [], chat: [],
};
/* agente1 já tem perfil, peso ao longo das semanas e alguns dias de diário: serve para ver as telas com dados */
(function semearAgente1() {
  const u = db.usuarios.find((x) => x.email === 'agente1@exemplo.test');
  if (!u) return;
  Object.assign(u, { peso: 82.1, altura: 178, idade: 27, sexo: 'M', nivel_atividade: 'moderado', data_cadastro: '2026-10-14T12:00:00Z' });
  const dia = (atras) => new Date(Date.now() - 3 * 36e5 - atras * 864e5).toISOString().slice(0, 10);
  db.pesos = [[42, 86.4], [35, 85.2], [28, 84.7], [21, 83.9], [14, 83.1], [7, 82.6], [0, 82.1]].map(([a, p]) => ({ usuario_id: u.id, data: dia(a), peso: p }));
  db.metas.push({ usuario_id: u.id, peso_alvo: 78, foco_principal: 'hipertrofia', objetivo_atual: 'ganhar_massa' });
  [0, 1, 2, 3, 5, 6, 8].forEach((a, i) => db.diario.push({ id: 900 + i, usuario_id: u.id, data: dia(a), refeicao: 'almoco', nome_alimento: 'Arroz integral cozido', alimento_id: '1', quantidade_g: 150, kcal: 1900 - i * 40, proteina: 120 + i * 3, carboidratos: 220, gordura: 60, fibra: 24, sodio_mg: 900, origem: 'busca', estimado: 0 }));
})();
const minusculo = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function linhas(r) { return { recordset: r, recordsets: [r], rowsAffected: [r.length] }; }
const feito = (n = 1) => ({ recordset: [], recordsets: [[]], rowsAffected: [n] });

function responder(q, e) {
  const s = q.replace(/\s+/g, ' ').trim();
  const uid = e.usuario_id ?? e.id;

  if (s.includes("OBJECT_ID('dbo.vwAlimentos')")) return linhas([{ vw_alimentos_id: null }]);
  if (/medidasCaseiras/.test(s)) return linhas([]);
  if (/FROM tbltacoNL|FROM vwAlimentos/.test(s)) {
    if (/CAST\(id_alimento AS/.test(s)) {
      const ids = Object.values(e).map(String);
      return linhas(taco.filter((a) => ids.includes(String(a.id_alimento))));
    }
    const termo = Object.values(e).find((v) => typeof v === 'string' && v.includes('%'));
    if (!termo) return linhas(taco);
    const t = minusculo(termo.replace(/[%\[\]]/g, '')).trim();
    return linhas(taco.filter((a) => minusculo(a.nome_alimento).replace(/-/g, ' ').includes(t)).slice(0, 40));
  }

  /* usuários e perfil */
  if (/FROM usuarios WHERE email = @email/.test(s)) return linhas(db.usuarios.filter((u) => u.email === e.email));
  if (/^INSERT INTO usuarios/.test(s)) {
    db.usuarios.push({ id: ++seq, nome: e.nome, email: e.email, senha_hash: e.senha, email_confirmado: true, peso: null, altura: null, idade: null });
    return feito();
  }
  if (/FROM usuarios u/.test(s)) {
    const u = db.usuarios.find((x) => x.id === uid);
    if (!u) return linhas([]);
    const m = db.metas.find((x) => x.usuario_id === u.id) || {};
    const f = db.fichas.filter((x) => x.usuario_id === u.id).pop() || {};
    return linhas([{ ...u, senha_hash: undefined, pesoDesejado: m.peso_alvo ?? null, peso_alvo: m.peso_alvo ?? null, foco: m.foco_principal ?? null, foco_principal: m.foco_principal ?? null, objetivo: m.objetivo_atual || f.objetivo || null, total_kcal: f.total_kcal ?? null, total_proteina: f.total_proteina ?? null, total_carboidratos: f.total_carboidratos ?? null, total_gordura: f.total_gordura ?? null, total_fibra: f.total_fibra ?? null, ficha_data_criacao: f.data_criacao ?? null, total_fichas: db.fichas.filter((x) => x.usuario_id === u.id).length, data_cadastro: u.data_cadastro || '2026-11-20T12:00:00Z' }]);
  }
  if (/FROM usuarios WHERE id = @id/.test(s) && /^SELECT/.test(s)) {
    // o banco de verdade só devolve as colunas pedidas: sem "*", o hash da senha nunca vai junto
    const todas = /^SELECT \*/.test(s);
    return linhas(db.usuarios.filter((u) => u.id === uid).map((u) => (todas ? u : { ...u, senha_hash: undefined })));
  }
  if (/^UPDATE usuarios SET nome/.test(s)) {
    const u = db.usuarios.find((x) => x.id === uid);
    if (u) Object.assign(u, { nome: e.nome, peso: e.peso, altura: e.altura, idade: e.idade }, 'sexo' in e ? { sexo: e.sexo } : {}, 'atividade' in e ? { nivel_atividade: e.atividade } : {});
    return feito(u ? 1 : 0);
  }
  if (/DELETE FROM usuarios/.test(s)) { db.usuarios = db.usuarios.filter((u) => u.id !== uid); return feito(); }
  if (/metasUsuario/.test(s) && !/FROM usuarios/.test(s)) {
    let m = db.metas.find((x) => x.usuario_id === uid);
    if (/^DELETE/.test(s)) return feito();
    if (/^SELECT/.test(s)) return linhas(m ? [m] : []);
    if (!m) db.metas.push((m = { usuario_id: uid }));
    if ('objetivo' in e) m.objetivo_atual = e.objetivo;
    if ('peso_alvo' in e) Object.assign(m, { peso_alvo: e.peso_alvo, foco_principal: e.foco_principal });
    return feito();
  }

  /* diário */
  if (/^INSERT INTO diarioRefeicoes/.test(s) && /SELECT usuario_id/.test(s)) {
    const copia = db.diario.filter((x) => x.usuario_id === uid && x.data === e.de && x.refeicao === e.refeicao);
    copia.forEach((x) => db.diario.push({ ...x, id: ++seq, data: e.para }));
    return feito(copia.length);
  }
  if (/^INSERT INTO diarioRefeicoes/.test(s)) {
    for (let i = 0; `n${i}` in e; i++) {
      db.diario.push({ id: ++seq, usuario_id: e.usuario_id, data: e.data, refeicao: e.refeicao, nome_alimento: e[`n${i}`], alimento_id: e[`a${i}`], quantidade_g: e[`q${i}`], kcal: e[`k${i}`], proteina: e[`p${i}`], carboidratos: e[`c${i}`], gordura: e[`g${i}`], fibra: e[`f${i}`], sodio_mg: e[`s${i}`], origem: e[`o${i}`], estimado: e[`e${i}`] });
    }
    return feito();
  }
  if (/UPDATE diarioRefeicoes/.test(s)) {
    const x = db.diario.find((i) => i.id === e.id && i.usuario_id === uid);
    if (!x) return feito(0);
    const r = e.q / x.quantidade_g;
    ['kcal', 'proteina', 'carboidratos', 'gordura', 'fibra', 'sodio_mg'].forEach((c) => { x[c] = Math.round(x[c] * r * 100) / 100; });
    x.quantidade_g = e.q;
    return feito();
  }
  if (/DELETE FROM diarioRefeicoes/.test(s)) {
    const antes = db.diario.length;
    db.diario = db.diario.filter((i) => !((/WHERE id = @id/.test(s) ? i.id === e.id : true) && i.usuario_id === uid));
    return feito(antes - db.diario.length);
  }
  if (/FROM diarioRefeicoes/.test(s)) {
    let meus = db.diario.filter((i) => i.usuario_id === uid);
    if (/SUM\(/.test(s)) {
      const porDia = {};
      meus.forEach((i) => { const d = (porDia[i.data] = porDia[i.data] || { data: i.data, kcal: 0, proteina: 0, itens: 0 }); d.kcal += i.kcal; d.proteina += i.proteina; d.itens += 1; });
      return linhas(Object.values(porDia).sort((a, b) => a.data.localeCompare(b.data)));
    }
    if (e.data) meus = meus.filter((i) => i.data === e.data);
    if (e.refeicao) meus = meus.filter((i) => i.refeicao === e.refeicao);
    if (/ORDER BY id DESC/.test(s)) meus = meus.slice().reverse();
    return linhas(meus);
  }
  if (/FROM diarioAgua|diarioAgua \(/.test(s)) {
    if (/COUNT/.test(s)) return linhas([{ dias: db.agua.filter((x) => x.usuario_id === uid && x.copos > 0).length }]);
    let a = db.agua.find((x) => x.usuario_id === uid && x.data === e.data);
    if (/^SELECT/.test(s)) return linhas(a ? [a] : []);
    if (!a) db.agua.push((a = { usuario_id: uid, data: e.data }));
    a.copos = e.copos;
    return feito();
  }
  if (/refeicoesSalvas/.test(s)) {
    if (/COUNT/.test(s)) return linhas([{ n: db.salvas.filter((x) => x.usuario_id === uid).length }]);
    if (/^INSERT/.test(s)) { db.salvas.push({ id: ++seq, usuario_id: uid, nome: e.nome, itens: e.itens }); return feito(); }
    if (/^DELETE/.test(s)) { const n = db.salvas.length; db.salvas = db.salvas.filter((x) => !(x.id === e.id && x.usuario_id === uid)); return feito(n - db.salvas.length); }
    return linhas(db.salvas.filter((x) => x.usuario_id === uid).reverse());
  }

  if (/pesoHistorico/.test(s)) {
    db.pesos = db.pesos || [];
    if (/^MERGE/.test(s)) {
      const hoje = agora().toISOString().slice(0, 10);
      const l = db.pesos.find((x) => x.usuario_id === uid && x.data === hoje);
      if (l) l.peso = e.peso; else db.pesos.push({ usuario_id: uid, data: hoje, peso: e.peso });
      return feito();
    }
    return /^SELECT/.test(s) ? linhas(db.pesos.filter((x) => x.usuario_id === uid).sort((a, b) => a.data.localeCompare(b.data))) : feito();
  }
  if (/perfilNutricional/.test(s)) {
    db.prefs = db.prefs || [];
    let l = db.prefs.find((x) => x.usuario_id === uid);
    if (/^SELECT/.test(s)) return linhas(l ? [l] : []);
    if (!l) db.prefs.push((l = { usuario_id: uid }));
    ['restricoes', 'alergias', 'nao_gosto', 'refeicoes_dia', 'cintura_cm'].forEach((c) => { if (c in e) l[c] = e[c]; });
    return feito();
  }

  /* fichas */
  if (/INSERT INTO fichaAlimentar/.test(s)) {
    const f = { id: ++seq, usuario_id: uid, objetivo: e.objetivo, total_kcal: e.total_kcal ?? e.kcal ?? 0, total_proteina: e.total_proteina ?? e.proteina ?? 0, total_carboidratos: e.total_carboidratos ?? e.carboidratos ?? 0, total_gordura: e.total_gordura ?? e.gordura ?? 0, total_fibra: e.total_fibra ?? e.fibra ?? 0, data_criacao: agora() };
    db.fichas.push(f);
    return linhas([{ id: f.id }]);
  }
  if (/INSERT INTO fichaAlimentos/.test(s)) { db.itensFicha.push({ ...e }); return feito(); }
  if (/fichaAlimentar|fichaAlimentos/.test(s)) {
    if (/^DELETE FROM fichaAlimentos/.test(s)) return feito();
    if (/^DELETE FROM fichaAlimentar/.test(s)) { const n = db.fichas.length; db.fichas = db.fichas.filter((f) => !(f.id === Number(e.id ?? e.ficha_id))); return feito(n - db.fichas.length || 1); }
    if (/FROM fichaAlimentos/.test(s)) return linhas(db.itensFicha.filter((i) => Number(i.ficha_id) === Number(e.ficha_id)).map((i) => ({ food_id: i.alimento_id, nome_alimento: i.nome_alimento, quantity_g: i.quantity_g ?? i.quantidade_g ?? 100, meal_type: i.meal_type ?? null })));
    let meus = db.fichas.filter((f) => f.usuario_id === uid).slice().reverse();
    if (/WHERE id = @id/.test(s)) meus = db.fichas.filter((f) => f.id === Number(e.id) && f.usuario_id === (e.usuario_id ?? f.usuario_id));
    if (/COUNT\(/.test(s)) return linhas([{ total: meus.length, n: meus.length }]);
    return linhas(meus);
  }

  /* cardápio, chat e o resto */
  if (/FROM cardapios/.test(s)) return linhas(db.cardapios.filter((c) => c.usuario_id === uid).slice(-1));
  if (/INSERT INTO chatHistorico/.test(s)) return feito();
  if (/COUNT\(\*\).*chatHistorico|chatHistorico.*COUNT/.test(s)) return linhas([{ total: 0, favoritas: 0 }]);
  if (/lembretes|fotosPerfil|chatHistorico|cardapios|usoVisitante|ssoCodigos|treino\./.test(s)) return /^SELECT/.test(s) ? linhas([]) : feito();

  fs.appendFileSync(NAO_SIMULADAS, s.slice(0, 160) + '\n');
  return linhas([]);
}

function bancoFalso() {
  if (bancoFalso.pronto) return bancoFalso.pronto;
  function Request() {
    if (!(this instanceof Request)) return new Request();
    this.entradas = {};
  }
  Request.prototype.input = function (nome, tipo, valor) { this.entradas[nome] = valor === undefined ? tipo : valor; return this; };
  Request.prototype.query = async function (q) { return responder(q, this.entradas); };
  Request.prototype.batch = Request.prototype.query;
  function Transaction() {}
  Transaction.prototype.begin = Transaction.prototype.commit = Transaction.prototype.rollback = async () => {};
  const tipos = new Proxy({ Request, Transaction }, { get: (alvo, nome) => alvo[nome] || (() => 'tipo') });
  bancoFalso.pronto = { sql: tipos, poolPromise: Promise.resolve({ request: () => new Request(), connected: true }) };
  return bancoFalso.pronto;
}

const app = require(path.join(RAIZ, 'src', 'app'));
fs.writeFileSync(NAO_SIMULADAS, '');
for (const porta of [3105, 3106, 3107, 3108]) app.listen(porta, '127.0.0.1');
console.log(`Servidor de TESTE (banco falso) em http://localhost:3105 · usuários em ${ARQ_USUARIOS} · ${hoje()}`);
