/** Casamento do nome reconhecido na foto com a TACO. */
const mockLinhas = ['Canjica-com-leite-integral', 'Leite-de-coco', 'Leite-de-cabra', 'Leite-de-vaca-integral-po', 'Arroz-tipo-1-cozido', 'Arroz-integral-cru', 'Frango-peito-sem-pele-grelhado', 'Carne-bovina-patinho-grelhado']
  .map((nome_alimento, i) => ({ id_alimento: String(i + 1), nome_alimento, energia_kcal: '100' }));
let mockRetorno = mockLinhas;
jest.mock('../src/config/db', () => ({
  sql: { VarChar: 'VarChar', Int: 'Int' },
  poolPromise: Promise.resolve({ request: () => ({ input() { return this; }, async query() { return { recordset: mockRetorno }; } }) }),
}));

const { acharNaTaco } = require('../src/services/diarioRepo');
const nome = async (t) => (await acharNaTaco(t))?.nome_alimento ?? null;

beforeEach(() => { mockRetorno = mockLinhas; });

test('"leite integral" não vira canjica nem leite de coco: sem o líquido na TACO, fica a estimativa da IA', async () => {
  expect(await nome('leite integral')).toBeNull();
});

test('"leite em pó" casa com o leite em pó', async () => {
  expect(await nome('leite em pó')).toBe('Leite-de-vaca-integral-po');
});

test('casamentos comuns continuam: arroz cozido, frango grelhado', async () => {
  expect(await nome('arroz cozido')).toBe('Arroz-tipo-1-cozido');
  expect(await nome('frango grelhado')).toBe('Frango-peito-sem-pele-grelhado');
});

test('quando nenhum nome começa com a primeira palavra, vale quem contém duas delas', async () => {
  mockRetorno = [{ id_alimento: '8', nome_alimento: 'Carne-bovina-patinho-grelhado', energia_kcal: '219' }];
  expect(await nome('patinho grelhado')).toBe('Carne-bovina-patinho-grelhado');
});

test('prato pronto: feijão cozido ganha do cru, e frango não vira coração', async () => {
  mockRetorno = ['Feijao-carioca-cru', 'Feijao-carioca-cozido', 'Frango-coracao-grelhado', 'Frango-peito-sem-pele-grelhado']
    .map((nome_alimento, i) => ({ id_alimento: String(i + 1), nome_alimento, energia_kcal: '100' }));
  expect(await nome('feijão carioca')).toBe('Feijao-carioca-cozido');
  expect(await nome('frango grelhado')).toBe('Frango-peito-sem-pele-grelhado');
  expect(await nome('coração de frango grelhado')).toBe('Frango-coracao-grelhado');
});

test('o que se come cru continua casando (banana)', async () => {
  mockRetorno = [{ id_alimento: '1', nome_alimento: 'Banana-prata-crua', energia_kcal: '98' }];
  expect(await nome('banana')).toBe('Banana-prata-crua');
});

test('versões que não foram pedidas perdem: banana não vira doce em barra, mandioca não vira frita', async () => {
  mockRetorno = ['Banana-doce-em-barra', 'Banana-prata-crua', 'Mandioca-frita', 'Mandioca-cozida', 'Mandioca-crua']
    .map((nome_alimento, i) => ({ id_alimento: String(i + 1), nome_alimento, energia_kcal: '100' }));
  expect(await nome('banana')).toBe('Banana-prata-crua');
  expect(await nome('mandioca')).toBe('Mandioca-cozida');
});

test('palavra inteira: maçã não vira macaúba, tomate não vira purê', async () => {
  mockRetorno = ['Macauba-crua', 'Maca-Fuji-com-casca-crua', 'Tomate-pure', 'Tomate-salada']
    .map((nome_alimento, i) => ({ id_alimento: String(i + 1), nome_alimento, energia_kcal: '100' }));
  expect(await nome('maçã')).toBe('Maca-Fuji-com-casca-crua');
  expect(await nome('tomate')).toBe('Tomate-salada');
});

test('"leite" sozinho não vira leite de coco', async () => {
  expect(await nome('leite')).toBeNull();
});

test('palavra sozinha casa com o alimento do dia a dia: banana é a prata', async () => {
  mockRetorno = ['Banana-figo-crua', 'Banana-maca-crua', 'Banana-prata-crua']
    .map((nome_alimento, i) => ({ id_alimento: String(i + 1), nome_alimento, energia_kcal: '100' }));
  expect(await nome('banana')).toBe('Banana-prata-crua');
  expect(await nome('bananas')).toBe('Banana-prata-crua');
});
