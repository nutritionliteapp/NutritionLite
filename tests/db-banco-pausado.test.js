process.env.NODE_ENV = 'test';
process.env.DB_RETRY_WINDOW_MS = '2000';
process.env.DB_RETRY_WAIT_MS = '10';

// Driver de verdade: só a rede é simulada. Assim o teste quebra se uma atualização do mssql
// deixar de passar por onde a nova tentativa está ligada.
const sql = require('mssql');

const erroBanco = (mensagem, extra = {}) => Object.assign(new Error(mensagem), extra);
const pausado = () =>
  erroBanco('Failed to connect to servidor.database.windows.net:1433 in 15000ms', { code: 'ETIMEOUT' });

const mockPegarConexao = jest.fn();

async function abrirPool() {
  jest.spyOn(sql.ConnectionPool.prototype, 'connect').mockImplementation(function connectSimulado() {
    this.pool = { destroyed: false, acquire: () => ({ promise: mockPegarConexao() }) };
    this._connected = true;
    return Promise.resolve(this);
  });
  let modulo;
  jest.isolateModules(() => {
    jest.doMock('mssql', () => sql);
    modulo = require('../src/config/db');
  });
  return modulo.poolPromise;
}

afterEach(() => {
  jest.restoreAllMocks();
  mockPegarConexao.mockReset();
});

describe('config/db — banco que pausa com o pool já aberto', () => {
  test('a consulta espera o banco acordar em vez de falhar na primeira tentativa', async () => {
    const pool = await abrirPool();
    mockPegarConexao
      .mockImplementationOnce(() => Promise.reject(pausado()))
      .mockImplementationOnce(() => Promise.reject(pausado()))
      // o terceiro erro não é passageiro: encerra a consulta e mostra quantas vezes insistiu
      .mockImplementation(() => Promise.reject(erroBanco("Login failed for user 'x'.", { number: 18456 })));

    await expect(pool.request().query('SELECT 1')).rejects.toThrow(/Login failed/);
    expect(mockPegarConexao).toHaveBeenCalledTimes(3);
  });

  test('entrega a conexão assim que o banco responde', async () => {
    const pool = await abrirPool();
    const conexao = { connected: true };
    mockPegarConexao
      .mockImplementationOnce(() => Promise.reject(pausado()))
      .mockImplementation(() => Promise.resolve(conexao));

    await expect(pool.acquire()).resolves.toBe(conexao);
    expect(mockPegarConexao).toHaveBeenCalledTimes(2);
  });

  test('erro que não passa sozinho falha na hora', async () => {
    const pool = await abrirPool();
    mockPegarConexao.mockImplementation(() => Promise.reject(erroBanco('Invalid object name', { number: 208 })));

    await expect(pool.acquire()).rejects.toThrow(/Invalid object name/);
    expect(mockPegarConexao).toHaveBeenCalledTimes(1);
  });
});
