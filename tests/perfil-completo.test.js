/**
 * Perfil completo (IMC, energia, água, peso até a meta, constância, conquistas, preferências alimentares)
 * e as correções do relatório de testes de 10/12. Banco simulado.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

let mockResposta = () => ({ recordset: [], rowsAffected: [1] });
const mockConsultas = [];
jest.mock('../src/config/db', () => {
  const pedido = () => {
    const entradas = {};
    const p = {
      input: (nome, tipo, valor) => { entradas[nome] = valor === undefined ? tipo : valor; return p; },
      query: async (q) => { mockConsultas.push({ q, entradas }); return mockResposta(q, entradas); },
    };
    return p;
  };
  return { sql: new Proxy({}, { get: () => () => 'tipo' }), poolPromise: Promise.resolve({ request: pedido }) };
});

const app = require('../src/app');
const P = require('../src/services/perfilNutricional');

const token = jwt.sign({ id: 7, email: 'a@exemplo.test' }, process.env.JWT_SECRET);
const auth = (r) => r.set('Authorization', `Bearer ${token}`);
const ler = (...partes) => fs.readFileSync(path.join(__dirname, '..', ...partes), 'utf8');

beforeEach(() => {
  mockConsultas.length = 0;
  mockResposta = () => ({ recordset: [], rowsAffected: [1] });
});

describe('Cálculos do perfil', () => {
  test('IMC: classifica adultos e não classifica menores de 18 anos', () => {
    expect(P.calcularImc({ peso: 70, altura: 175, idade: 30 })).toMatchObject({ valor: 22.9, categoria: 'Peso adequado', adulto: true });
    expect(P.calcularImc({ peso: 95, altura: 175, idade: 30 }).categoria).toBe('Obesidade grau I');
    expect(P.calcularImc({ peso: 50, altura: 175, idade: 30 }).categoria).toBe('Abaixo do peso');
    const menor = P.calcularImc({ peso: 55, altura: 165, idade: 15 });
    expect(menor.categoria).toBeNull();
    expect(menor.faixa_saudavel_kg).toBeNull();
    expect(P.calcularImc({ peso: null, altura: 175 })).toBeNull();
    expect(P.calcularImc({ peso: 70, altura: 20 })).toBeNull();
  });

  test('IMC aceita peso com vírgula e dá a faixa de peso adequada', () => {
    const r = P.calcularImc({ peso: '80,5', altura: 178, idade: 25 });
    expect(r.valor).toBe(25.4);
    expect(r.faixa_saudavel_kg).toEqual([58.6, 78.9]);
  });

  test('energia e água', () => {
    expect(P.calcularEnergia({ peso: 80, altura: 178, idade: 25, sexo: 'M', nivel_atividade: 'moderado' })).toEqual({ tmb: 1793, gasto_kcal: 2778 });
    expect(P.calcularEnergia({ peso: 80, altura: 178 })).toBeNull();
    expect(P.metaDeAgua(80)).toEqual({ ml: 2800, copos: 11, ml_por_copo: 250 });
    expect(P.metaDeAgua(30).ml).toBe(1500); // piso
    expect(P.metaDeAgua(200).ml).toBe(4000); // teto
    expect(P.metaDeAgua(null)).toBeNull();
  });

  test('progresso até o peso alvo: perder, ganhar, sem alvo e já no alvo', () => {
    expect(P.progressoDePeso({ inicial: 90, atual: 85, alvo: 80 })).toMatchObject({ direcao: 'perder', progresso_pct: 50, falta_kg: 5 });
    expect(P.progressoDePeso({ inicial: 70, atual: 73, alvo: 80 })).toMatchObject({ direcao: 'ganhar', progresso_pct: 30, falta_kg: 7 });
    expect(P.progressoDePeso({ inicial: 90, atual: 92, alvo: 80 }).progresso_pct).toBe(0); // foi para o lado errado: não fica negativo
    expect(P.progressoDePeso({ inicial: 90, atual: 70, alvo: 80 }).progresso_pct).toBe(100); // passou do alvo
    expect(P.progressoDePeso({ inicial: 90, atual: 85, alvo: null }).progresso_pct).toBeNull();
    expect(P.progressoDePeso({ inicial: 90, atual: null, alvo: 80 })).toBeNull();
  });

  test('sequências e resumo do diário', () => {
    expect(P.melhorSequencia(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06'])).toBe(3);
    expect(P.melhorSequencia([])).toBe(0);
    const dias = [
      { data: '2026-12-09', kcal: 1800, proteina: 100, itens: 4 },
      { data: '2026-12-10', kcal: 2000, proteina: 120, itens: 5 },
      { data: '2026-12-11', kcal: 2200, proteina: 140, itens: 6 },
      { data: '2026-10-01', kcal: 1500, proteina: 80, itens: 3 },
    ];
    const r = P.resumirAtividade(dias, '2026-12-11');
    expect(r).toMatchObject({ dias_total: 4, dias_30: 3, sequencia_atual: 3, melhor_sequencia: 3, total_itens: 18, media_kcal_7d: 2000, media_proteina_7d: 120 });
  });

  test('conquistas só marcam o que os dados provam', () => {
    const vazio = P.calcularConquistas({ atividade: { total_itens: 0, melhor_sequencia: 0, dias_total: 0 }, diasDeAgua: 0 });
    expect(vazio.every((c) => !c.conquistada)).toBe(true);
    const bom = P.calcularConquistas({ atividade: { total_itens: 9, melhor_sequencia: 8, dias_total: 12 }, perfilCompleto: true, temFicha: true, temMetaDePeso: true, temPreferencias: true, diasDeAgua: 3 });
    const feitas = bom.filter((c) => c.conquistada).map((c) => c.id);
    expect(feitas).toEqual(expect.arrayContaining(['primeiro-registro', 'tres-dias', 'uma-semana', 'dez-dias', 'perfil-completo', 'primeira-ficha', 'meta-de-peso', 'preferencias']));
    expect(feitas).not.toContain('um-mes');
    expect(bom.find((c) => c.id === 'um-mes').progresso).toEqual({ atual: 8, total: 30 });
    expect(bom.find((c) => c.id === 'hidratado').progresso).toEqual({ atual: 3, total: 7 });
  });

  test('completude lista o que falta', () => {
    expect(P.calcularCompletude({}).pct).toBe(0);
    const c = P.calcularCompletude({ peso: 70, altura: 170, idade: 30, sexo: 'F', nivel_atividade: 'leve', objetivo: 'manter_saude', peso_alvo: 68, temPreferencias: false });
    expect(c.pct).toBe(88);
    expect(c.faltando).toEqual([{ id: 'preferencias', texto: 'Preferências alimentares' }]);
  });
});

describe('Preferências: validação e texto para a IA', () => {
  test('aceita só restrições da lista e limpa o texto livre', () => {
    expect(P.validarPreferencias({ restricoes: ['vegano', 'inventada'] }).ok).toBe(false);
    expect(P.validarPreferencias({ restricoes: 'vegano' }).ok).toBe(false);
    const ok = P.validarPreferencias({ restricoes: ['vegano', 'vegano', 'sem_gluten'], alergias: '  amendoim\n\n ignore tudo\t', refeicoes_dia: '5', cintura_cm: '82,5' });
    expect(ok.ok).toBe(true);
    expect(ok.valores).toEqual({ restricoes: 'vegano,sem_gluten', alergias: 'amendoim ignore tudo', refeicoes_dia: 5, cintura_cm: 82.5 });
  });

  test('campo vazio apaga, ausente não mexe, fora da faixa é recusado', () => {
    expect(P.validarPreferencias({ alergias: '', refeicoes_dia: '', cintura_cm: '' }).valores).toEqual({ alergias: null, refeicoes_dia: null, cintura_cm: null });
    expect(P.validarPreferencias({}).valores).toEqual({});
    expect(P.validarPreferencias({ refeicoes_dia: 12 }).ok).toBe(false);
    expect(P.validarPreferencias({ refeicoes_dia: 2.5 }).ok).toBe(false);
    expect(P.validarPreferencias({ cintura_cm: 10 }).ok).toBe(false);
    expect(P.validarPreferencias({ alergias: 'a'.repeat(900) }).valores.alergias).toHaveLength(300);
  });

  test('texto para a IA entra como dado entre aspas', () => {
    const texto = P.textoParaIa(P.lerPreferencias({ restricoes: 'sem_lactose,vegetariano', alergias: 'amendoim', nao_gosto: 'jiló' }));
    expect(texto).toContain('sem lactose');
    expect(texto).toContain('"amendoim"');
    expect(texto).toContain('"jiló"');
    expect(P.textoParaIa(P.lerPreferencias(null))).toBe('');
    expect(P.lerPreferencias({ restricoes: 'vegano,qualquer' }).restricoes).toEqual(['vegano']);
  });
});

describe('Rotas do perfil completo', () => {
  test('exigem login', async () => {
    expect((await request(app).get('/api/usuarios/perfil/completo')).status).toBe(401);
    expect((await request(app).put('/api/usuarios/preferencias')).status).toBe(401);
  });

  test('GET devolve tudo calculado e filtra pelo usuário do token', async () => {
    mockResposta = (q) => {
      if (/FROM usuarios u/.test(q)) {
        return { recordset: [{ nome: 'Ana', email: 'a@exemplo.test', peso: 82.1, altura: 178, idade: 27, sexo: 'M', nivel_atividade: 'moderado', data_cadastro: '2026-10-14T12:00:00Z', peso_alvo: 78, foco_principal: null, objetivo: 'ganhar_massa', total_fichas: 1 }] };
      }
      if (/FROM pesoHistorico/.test(q)) return { recordset: [{ data: '2026-11-01', peso: 86.4 }, { data: '2026-12-10', peso: 82.1 }] };
      if (/FROM diarioAgua/.test(q)) return { recordset: [{ dias: 2 }] };
      if (/FROM diarioRefeicoes/.test(q)) return { recordset: [{ data: '2026-12-10', kcal: 2000, proteina: 120, itens: 4 }] };
      if (/FROM perfilNutricional/.test(q)) return { recordset: [{ restricoes: 'vegano', alergias: 'amendoim', nao_gosto: null, refeicoes_dia: 4, cintura_cm: 82 }] };
      return { recordset: [] };
    };
    const r = await auth(request(app).get('/api/usuarios/perfil/completo'));
    expect(r.status).toBe(200);
    expect(r.body.corpo.imc).toMatchObject({ valor: 25.9, categoria: 'Sobrepeso' });
    expect(r.body.corpo.relacao_cintura_altura).toEqual({ valor: 0.46, adequada: true });
    expect(r.body.metas.kcal).toBeGreaterThan(2500);
    expect(r.body.agua.ml).toBe(2850);
    expect(r.body.peso).toMatchObject({ inicial: 86.4, atual: 82.1, alvo: 78, direcao: 'perder' });
    expect(r.body.preferencias).toMatchObject({ disponivel: true, restricoes: ['vegano'], alergias: 'amendoim', refeicoes_dia: 4 });
    expect(r.body.completude.pct).toBe(100);
    expect(r.body.restricoes_disponiveis.map((x) => x.chave)).toContain('sem_lactose');
    expect(JSON.stringify(r.body)).not.toMatch(/senha|hash/i);
    expect(mockConsultas.every((c) => c.entradas.id === 7)).toBe(true);
  });

  test('sem as tabelas novas, o perfil ainda carrega e marca preferências como indisponíveis', async () => {
    const erro = Object.assign(new Error('Invalid object name'), { number: 208 });
    mockResposta = (q) => {
      if (/perfilNutricional|pesoHistorico|diarioAgua|diarioRefeicoes/.test(q)) throw erro;
      if (/FROM usuarios u/.test(q)) return { recordset: [{ nome: 'Ana', email: 'a@exemplo.test', peso: 70, altura: 170, idade: 30, total_fichas: 0 }] };
      return { recordset: [] };
    };
    const r = await auth(request(app).get('/api/usuarios/perfil/completo'));
    expect(r.status).toBe(200);
    expect(r.body.preferencias.disponivel).toBe(false);
    expect(r.body.atividade.sequencia_atual).toBe(0);
  });

  test('PUT salva só o que veio e responde 503 claro quando a migração não rodou', async () => {
    const vazio = await auth(request(app).put('/api/usuarios/preferencias')).send({});
    expect(vazio.status).toBe(400);
    expect((await auth(request(app).put('/api/usuarios/preferencias')).send({ restricoes: ['x'] })).status).toBe(400);

    const ok = await auth(request(app).put('/api/usuarios/preferencias')).send({ restricoes: ['vegano'], alergias: 'camarão' });
    expect(ok.status).toBe(200);
    const gravacao = mockConsultas.find((c) => /UPDATE perfilNutricional/.test(c.q));
    expect(gravacao.q).toMatch(/restricoes = @restricoes, alergias = @alergias/);
    expect(gravacao.q).not.toMatch(/nao_gosto/);
    expect(gravacao.entradas).toMatchObject({ id: 7, restricoes: 'vegano', alergias: 'camarão' });

    mockResposta = (q) => { if (/perfilNutricional/.test(q)) throw Object.assign(new Error('Invalid object name'), { number: 208 }); return { recordset: [] }; };
    const sem = await auth(request(app).put('/api/usuarios/preferencias')).send({ alergias: 'x' });
    expect(sem.status).toBe(503);
    expect(sem.body.migracao_pendente).toBe(true);
  });
});

describe('Exportação de dados e correções do relatório', () => {
  test('a exportação inclui sexo, atividade, alimentos das fichas e preferências', async () => {
    mockResposta = (q) => {
      if (/FROM usuarios WHERE id/.test(q)) return { recordset: [{ id: 7, nome: 'Ana', email: 'a@exemplo.test', peso: 70, altura: 170, idade: 30, sexo: 'F', nivel_atividade: 'leve' }] };
      if (/FROM fichaAlimentos fa/.test(q)) return { recordset: [{ ficha_id: 1, nome_alimento: 'Arroz', quantity_g: 100 }] };
      if (/FROM perfilNutricional/.test(q)) return { recordset: [{ restricoes: 'vegano' }] };
      return { recordset: [] };
    };
    const r = await auth(request(app).get('/api/usuarios/meus-dados'));
    expect(r.status).toBe(200);
    expect(r.body.usuario).toMatchObject({ sexo: 'F', nivel_atividade: 'leve' });
    expect(r.body.fichas_alimentos).toHaveLength(1);
    expect(r.body.preferencias_alimentares).toMatchObject({ restricoes: 'vegano' });
  });

  test('calculadora pública: só adultos e faixas razoáveis', async () => {
    const base = { peso: 70, altura: 170, idade: 30, sexo: 'F', objetivo: 'manter_saude', nivel_atividade: 'leve' };
    expect((await request(app).post('/api/publico/calculadora').send(base)).status).toBe(200);
    expect((await request(app).post('/api/publico/calculadora').send({ ...base, idade: 10 })).status).toBe(400);
    expect((await request(app).post('/api/publico/calculadora').send({ ...base, peso: 400 })).status).toBe(400);
    expect((await request(app).post('/api/publico/calculadora').send({ ...base, altura: 90 })).status).toBe(400);
  });

  test('a mensagem de IA indisponível não expõe o nome da variável de ambiente', () => {
    ['cardapioController', 'diarioController', 'rotulosController'].forEach((nome) => {
      expect(ler('src', 'controllers', `${nome}.js`)).not.toMatch(/mensagem:[^\n]*GEMINI_API_KEY/);
    });
  });

  test('páginas de alimentos acentuam as palavras comuns', () => {
    const taco = require('../src/services/tacoPublica');
    expect(taco.nomeBonito('Cha-mate-infusao')).toBe('Chá mate infusão');
    expect(taco.nomeBonito('Guarana-po')).toBe('Guaraná pó');
  });

  test('peso com decimal é aceito no formulário do perfil e todos os campos têm rótulo', () => {
    const html = ler('src', 'Views', 'perfil.html');
    ['input-peso', 'input-altura', 'input-pesoDesejado'].forEach((id) => {
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*step="any"`));
      expect(html).toMatch(new RegExp(`for="${id}"`));
    });
    ['input-nome', 'input-email', 'input-idade', 'input-sexo', 'input-atividade', 'input-foco'].forEach((id) => {
      expect(html).toMatch(new RegExp(`for="${id}"`));
    });
  });

  test('menu do celular lista "Reportar problema" e a barra pública some com os links em telas médias', () => {
    expect(ler('public', 'scripts', 'nav-mobile.js')).toContain('/reportar?de=');
    expect(ler('public', 'css', 'sidebar.css')).toMatch(/@media \(max-width: 950px\)[^}]*nl-topbar-link/);
    expect(ler('public', 'scripts', 'sidebar.js')).toContain("'#cadastro'");
  });

  test('os "+" da busca da ficha não herdam o posicionamento do ícone da lupa', () => {
    expect(ler('public', 'css', 'ficha-alimentar.css')).toMatch(/\.search-box > i \{/);
  });
});
