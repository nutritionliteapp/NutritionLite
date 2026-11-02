/*
  Migration 011 — popularidade dos alimentos (busca mostra primeiro o mais procurado)

  Acrescenta alimentosExtra.popularidade (0–100, calculada em scripts/dados-alimentos/popularidade.js) e a expõe
  na view dbo.vwAlimentos (NULL para a TACO). A busca usa a coluna só para desempatar alimentos igualmente
  relevantes: "Milk, whole" antes de "Milk, sheep". Sem esta migration a busca funciona igual, sem esse desempate.

  Depois de aplicar, recarregue as bases para preencher a coluna:  npm run importar:alimentos
  NÃO aplicar em produção sem autorização. Idempotente. Aplicar com:  npm run migrar
*/

IF OBJECT_ID('dbo.alimentosExtra', 'U') IS NOT NULL AND COL_LENGTH('dbo.alimentosExtra', 'popularidade') IS NULL
  ALTER TABLE dbo.alimentosExtra ADD popularidade TINYINT NULL;
GO

IF OBJECT_ID('dbo.alimentosExtra', 'U') IS NOT NULL
EXEC('
CREATE OR ALTER VIEW dbo.vwAlimentos AS
SELECT
  id_alimento, nome_alimento, umidade, energia_kcal, energia_kj, proteina, lipideos, colesterol, carboidratos,
  fibra_alimentar, cinzas, calcio, magnesio, manganes, fosforo, ferro, sodio, potassio, cobre, zinco, retinol,
  tiamina, riboflavina, piridoxina, niacina, vitamina_C,
  CAST(preco_medio AS DECIMAL(10, 2)) AS preco_medio,
  CAST(''TACO'' AS VARCHAR(12))       AS fonte,
  CAST(''BR'' AS CHAR(2))             AS regiao,
  CAST(NULL AS NVARCHAR(255))         AS nome_original,
  CAST(NULL AS NVARCHAR(120))         AS categoria,
  CAST(NULL AS TINYINT)               AS popularidade
FROM dbo.tbltacoNL
UNION ALL
SELECT
  id_alimento, nome_alimento, umidade, energia_kcal, energia_kj, proteina, lipideos, colesterol, carboidratos,
  fibra_alimentar, cinzas, calcio, magnesio, manganes, fosforo, ferro, sodio, potassio, cobre, zinco, retinol,
  tiamina, riboflavina, piridoxina, niacina, vitamina_C,
  preco_medio, fonte, regiao, nome_original, categoria, popularidade
FROM dbo.alimentosExtra
');
GO
