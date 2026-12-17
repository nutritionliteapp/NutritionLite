/** A dica do diário respeita a alimentação da pessoa, e os nomes da TACO aparecem com acento. */
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-at-least-32-chars!!';
process.env.NODE_ENV = 'test';

let mockPrefs = null;
jest.mock('../src/config/db', () => {
  const pedido = () => ({
    input() { return this; },
    async query(q) {
      if (/FROM perfilNutricional/.test(q)) return { recordset: mockPrefs ? [mockPrefs] : [] };
      if (/FROM usuarios u/.test(q)) return { recordset: [{ nome: 'A', peso: 70, altura: 170, idade: 25, objetivo: 'ganhar_massa', sexo: 'M', nivel_atividade: 'moderado' }] };
      if (/FROM diarioRefeicoes/.test(q)) return { recordset: [{ id: 1, refeicao: 'almoco', nome_alimento: 'Arroz', quantidade_g: 100, kcal: 128, proteina: 2.5, carboidratos: 28, gordura: 0, fibra: 1.6 }] };
      if (/vw_alimentos_id/.test(q)) return { recordset: [{ vw_alimentos_id: null }] };
      if (/FROM tbltacoNL/.test(q)) return { recordset: [{ id_alimento: '9', nome_alimento: 'Feijao-carioca-cozido', energia_kcal: '76' }] };
      return { recordset: [] };
    },
  });
  return { sql: { Int: 'Int', VarChar: 'VarChar' }, poolPromise: Promise.resolve({ request: pedido }) };
});

const jwt = require('jsonwebtoken');
const app = require('../src/app');
const repo = require('../src/services/diarioRepo');
const base = require('../src/services/alimentosBase');
const { dicaDoDia } = require('../src/services/metasDiarias');

const progresso = { kcal: { pct: 40, falta: 1200 }, proteina: { pct: 10, falta: 76.5 }, fibra: { pct: 10, falta: 20 } };
const semFibra = { ...progresso, proteina: { pct: 90, falta: 5 } };
const prefs = (p) => ({ restricoes: [], alergias: '', nao_gosto: '', ...p });
const dica = (p) => dicaDoDia(progresso, 18, 2, p).texto;

describe('Dica de proteína', () => {
  test('sem preferências, continua como era', () => {
    expect(dica()).toBe('Faltam 77 g de proteína hoje. Ovos, frango, atum, feijão com arroz ou iogurte ajudam a fechar a conta.');
    expect(dica(prefs())).toBe(dica());
  });

  test.each([
    ['vegetariano', /frango|atum/i, /ovos/i],
    ['vegano', /ovos|frango|atum|iogurte/i, /tofu/i],
    ['sem_lactose', /iogurte/i, /frango/i],
    ['sem_ovo', /ovos/i, /frango/i],
    ['sem_frutos_do_mar', /atum/i, /frango/i],
  ])('%s: não sugere o que a pessoa não come', (restricao, proibido, esperado) => {
    const t = dica(prefs({ restricoes: [restricao] }));
    expect(t).not.toMatch(proibido);
    expect(t).toMatch(esperado);
  });

  test('"não gosto" tira o alimento, com ou sem acento e no plural', () => {
    expect(dica(prefs({ nao_gosto: 'ovo, feijao' }))).not.toMatch(/ovos|feijão/i);
  });

  test('com alergia escrita à mão, não cita alimento nenhum (texto livre pode dizer qualquer coisa)', () => {
    const p = prefs({ alergias: 'APLV' });
    expect(dica(p)).not.toMatch(/ovos|frango|atum|feijão|iogurte|lentilha|tofu/i);
    expect(dica(p)).toMatch(/Faltam 77 g de proteína hoje/);
    expect(dicaDoDia(semFibra, 18, 2, p).texto).not.toMatch(/feijão/i);
  });

  test('a rota lê as preferências salvas', async () => {
    const hora = jest.spyOn(repo, 'horaBrasilia').mockReturnValue(18);
    mockPrefs = { restricoes: 'vegetariano', alergias: null, nao_gosto: null };
    const token = jwt.sign({ id: 1, email: 'a@exemplo.test' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const r = await request(app).get('/api/diario/dica').set('Authorization', `Bearer ${token}`);
    hora.mockRestore();
    expect(r.status).toBe(200);
    expect(r.body.dica.tipo).toBe('proteina');
    expect(r.body.dica.texto).not.toMatch(/frango|atum/i);
  });
});

describe('Nomes da TACO com acento', () => {
  test('na busca do diário e no que é salvo', () => {
    expect(base.nomeLegivel('Baiao-de-dois-arroz-e-feijao-de-corda')).toBe('Baião de dois arroz e feijão de corda');
    expect(base.nomeParaSalvar('9', 'Creme-de-arroz-po')).toBe('Creme de arroz pó');
    expect(base.nomeParaSalvar('US1', 'Pure maple syrup')).toBe('Pure maple syrup');
  });

  test('na consulta da Tabela TACO', async () => {
    const r = await request(app).get('/api/alimentos/consulta?busca=feijao');
    expect(r.status).toBe(200);
    expect(r.body[0].nome_alimento).toBe('Feijão carioca cozido');
  });
});
