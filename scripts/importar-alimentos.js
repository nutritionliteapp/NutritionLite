/**
 * Carrega as bases extras de alimentos (data/alimentos/*.json) no banco do .env.
 *
 *   npm run importar:alimentos                 -> IBGE (Brasil), USDA (EUA) e CIQUAL (Europa)
 *   npm run importar:alimentos -- --fonte usda -> só uma base (ibge | usda | ciqual)
 *   npm run importar:alimentos -- --simular    -> só mostra o que seria feito, sem gravar
 *
 * Pré-requisito: a migration 009 (npm run migrar). Pode rodar de novo à vontade: cada base é substituída por inteiro,
 * dentro de uma transação (se algo falhar, nada muda). A TACO (tbltacoNL) nunca é tocada.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, '..', 'data', 'alimentos');
const ARQUIVOS = { ibge: 'ibge.json', usda: 'usda.json', ciqual: 'ciqual.json' };
const TAMANHO_LOTE = 1000;

/** 12.5 → "12,5" (a TACO guarda texto com vírgula decimal; o resto do app já sabe ler assim). */
function formatar(n) {
  return n === null || n === undefined ? null : String(n).replace('.', ',');
}

/** JSON compacto → linhas prontas para a tabela alimentosExtra. */
function montarLinhas(dados) {
  return dados.itens.map((item) => {
    const linha = {
      id_alimento: String(item.id).slice(0, 100),
      nome_alimento: String(item.n).slice(0, 255),
      preco_medio: null,
      fonte: dados.fonte,
      regiao: dados.regiao,
      nome_original: item.o ? String(item.o).slice(0, 255) : null,
      categoria: item.c ? String(item.c).slice(0, 120) : null,
      popularidade: Number.isInteger(item.p) ? item.p : null,
    };
    dados.colunas.forEach((coluna, i) => { linha[coluna] = formatar(item.k[i]); });
    return linha;
  });
}

/** Medidas caseiras do arquivo: [{ id_alimento, descricao, gramas, fonte }]. Inclui as que o IBGE liga a alimentos da TACO. */
function montarMedidas(dados) {
  const saida = [];
  const juntar = (id, lista) => {
    for (const [descricao, gramas] of lista || []) {
      if (descricao && gramas > 0) saida.push({ id_alimento: String(id), descricao: String(descricao).slice(0, 120), gramas, fonte: dados.fonte });
    }
  };
  for (const item of dados.itens) juntar(item.id, item.m);
  for (const [id, lista] of Object.entries(dados.medidasTaco || {})) juntar(id, lista);
  return saida;
}

function lerFonte(nome) {
  const arquivo = path.join(PASTA, ARQUIVOS[nome]);
  if (!fs.existsSync(arquivo)) throw new Error(`Arquivo não encontrado: ${arquivo}`);
  return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
}

async function main() {
  const sql = require('mssql');
  const simular = process.argv.includes('--simular');
  const i = process.argv.indexOf('--fonte');
  const escolhidas = i > 0 ? [String(process.argv[i + 1] || '').toLowerCase()] : Object.keys(ARQUIVOS);
  for (const f of escolhidas) if (!ARQUIVOS[f]) throw new Error(`Fonte desconhecida: "${f}". Use ibge, usda ou ciqual.`);

  let temPopularidade = false;
  const pool = simular
    ? null
    : await new sql.ConnectionPool({
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        server: process.env.DB_SERVER,
        database: process.env.DB_NAME,
        port: parseInt(process.env.DB_PORT || '1433', 10),
        options: { encrypt: process.env.DB_ENCRYPT !== 'false', trustServerCertificate: process.env.DB_TRUST_CERT === 'true' },
        connectionTimeout: 60000,
        requestTimeout: 120000,
      }).connect();

  if (pool) {
    const r = await pool.request().query("SELECT OBJECT_ID('dbo.alimentosExtra') AS a, OBJECT_ID('dbo.medidasCaseiras') AS m, OBJECT_ID('dbo.vwAlimentos') AS v");
    const { a, m, v } = r.recordset[0];
    if (!a || !m || !v) throw new Error('A migration 009 ainda não foi aplicada. Rode antes:  npm run migrar');
    const c = await pool.request().query("SELECT COL_LENGTH('dbo.alimentosExtra', 'popularidade') AS p");
    temPopularidade = Boolean(c.recordset[0].p);
    if (!temPopularidade) console.log('Aviso: sem a coluna popularidade (migration 011); a busca não terá o desempate por popularidade.');
  }

  for (const nome of escolhidas) {
    const dados = lerFonte(nome);
    const linhas = montarLinhas(dados);
    const medidas = montarMedidas(dados);
    console.log(`${dados.fonte} (${dados.regiao}): ${linhas.length} alimentos, ${medidas.length} medidas caseiras`);
    if (simular) continue;

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).input('f', sql.VarChar, dados.fonte).query('DELETE FROM dbo.alimentosExtra WHERE fonte = @f');
      await new sql.Request(tx).input('f', sql.VarChar, dados.fonte).query('DELETE FROM dbo.medidasCaseiras WHERE fonte = @f');

      for (let ini = 0; ini < linhas.length; ini += TAMANHO_LOTE) {
        const t = new sql.Table('dbo.alimentosExtra');
        t.create = false;
        t.columns.add('id_alimento', sql.NVarChar(100), { nullable: false });
        t.columns.add('nome_alimento', sql.NVarChar(255), { nullable: false });
        for (const c of dados.colunas) t.columns.add(c, sql.NVarChar(50), { nullable: true });
        t.columns.add('preco_medio', sql.Decimal(10, 2), { nullable: true });
        t.columns.add('fonte', sql.VarChar(12), { nullable: false });
        t.columns.add('regiao', sql.Char(2), { nullable: false });
        t.columns.add('nome_original', sql.NVarChar(255), { nullable: true });
        t.columns.add('categoria', sql.NVarChar(120), { nullable: true });
        if (temPopularidade) t.columns.add('popularidade', sql.TinyInt, { nullable: true });
        for (const l of linhas.slice(ini, ini + TAMANHO_LOTE)) {
          const valores = [l.id_alimento, l.nome_alimento, ...dados.colunas.map((c) => l[c]), l.preco_medio, l.fonte, l.regiao, l.nome_original, l.categoria];
          if (temPopularidade) valores.push(l.popularidade);
          t.rows.add(...valores);
        }
        await new sql.Request(tx).bulk(t);
      }

      for (let ini = 0; ini < medidas.length; ini += TAMANHO_LOTE) {
        const t = new sql.Table('dbo.medidasCaseiras');
        t.create = false;
        t.columns.add('id_alimento', sql.NVarChar(100), { nullable: false });
        t.columns.add('descricao', sql.NVarChar(120), { nullable: false });
        t.columns.add('gramas', sql.Decimal(9, 2), { nullable: false });
        t.columns.add('fonte', sql.VarChar(12), { nullable: true });
        for (const m of medidas.slice(ini, ini + TAMANHO_LOTE)) t.rows.add(m.id_alimento, m.descricao, m.gramas, m.fonte);
        await new sql.Request(tx).bulk(t);
      }
      await tx.commit();
      console.log(`  ✔ ${dados.fonte} gravada`);
    } catch (erro) {
      await tx.rollback().catch(() => {});
      throw erro;
    }
  }

  if (pool) {
    const total = await pool.request().query('SELECT regiao, COUNT(*) AS n FROM dbo.vwAlimentos GROUP BY regiao ORDER BY regiao');
    console.log('Alimentos por região:', total.recordset.map((r) => `${r.regiao}=${r.n}`).join('  '));
    await pool.close();
  } else {
    console.log('(simulação: nada foi gravado)');
  }
}

if (require.main === module) {
  main().catch((erro) => {
    console.error('Falha ao importar alimentos:', erro.message);
    process.exit(1);
  });
}

module.exports = { formatar, montarLinhas, montarMedidas, ARQUIVOS };
