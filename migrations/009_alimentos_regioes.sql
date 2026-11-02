/*
  Migration 009 — mais alimentos, regiões e medidas caseiras

  - dbo.alimentosExtra : alimentos de outras bases (IBGE/POF no Brasil, USDA nos EUA, CIQUAL na Europa).
                         Mesmas colunas da tbltacoNL (valores em texto, vírgula decimal) + fonte/região/nome original.
  - dbo.vwAlimentos    : TACO + alimentosExtra juntas. A tbltacoNL NÃO muda (continua sendo o Brasil/TACO).
  - dbo.medidasCaseiras: "1 colher de sopa = 25 g" por alimento (IBGE e USDA), para o diário.

  Depois de aplicar, carregue os dados com:  npm run importar:alimentos
  NÃO aplicar em produção sem autorização. Idempotente. Aplicar com:  npm run migrar
*/

IF OBJECT_ID('dbo.alimentosExtra', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.alimentosExtra (
    id_alimento     NVARCHAR(100)  NOT NULL PRIMARY KEY,
    nome_alimento   NVARCHAR(255)  NOT NULL,
    umidade         NVARCHAR(50)   NULL,
    energia_kcal    NVARCHAR(50)   NULL,
    energia_kj      NVARCHAR(50)   NULL,
    proteina        NVARCHAR(50)   NULL,
    lipideos        NVARCHAR(50)   NULL,
    colesterol      NVARCHAR(50)   NULL,
    carboidratos    NVARCHAR(50)   NULL,
    fibra_alimentar NVARCHAR(50)   NULL,
    cinzas          NVARCHAR(50)   NULL,
    calcio          NVARCHAR(50)   NULL,
    magnesio        NVARCHAR(50)   NULL,
    manganes        NVARCHAR(50)   NULL,
    fosforo         NVARCHAR(50)   NULL,
    ferro           NVARCHAR(50)   NULL,
    sodio           NVARCHAR(50)   NULL,
    potassio        NVARCHAR(50)   NULL,
    cobre           NVARCHAR(50)   NULL,
    zinco           NVARCHAR(50)   NULL,
    retinol         NVARCHAR(50)   NULL,
    tiamina         NVARCHAR(50)   NULL,
    riboflavina     NVARCHAR(50)   NULL,
    piridoxina      NVARCHAR(50)   NULL,
    niacina         NVARCHAR(50)   NULL,
    vitamina_C      NVARCHAR(50)   NULL,
    preco_medio     DECIMAL(10, 2) NULL,
    fonte           VARCHAR(12)    NOT NULL,
    regiao          CHAR(2)        NOT NULL,
    nome_original   NVARCHAR(255)  NULL,
    categoria       NVARCHAR(120)  NULL
  );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_alimentosExtra_regiao' AND object_id = OBJECT_ID('dbo.alimentosExtra'))
  CREATE INDEX IX_alimentosExtra_regiao ON dbo.alimentosExtra (regiao, fonte);
GO

IF OBJECT_ID('dbo.medidasCaseiras', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.medidasCaseiras (
    id          INT IDENTITY(1, 1) PRIMARY KEY,
    id_alimento NVARCHAR(100) NOT NULL,
    descricao   NVARCHAR(120) NOT NULL,
    gramas      DECIMAL(9, 2) NOT NULL,
    fonte       VARCHAR(12)   NULL
  );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_medidasCaseiras_alimento' AND object_id = OBJECT_ID('dbo.medidasCaseiras'))
  CREATE INDEX IX_medidasCaseiras_alimento ON dbo.medidasCaseiras (id_alimento);
GO

CREATE OR ALTER VIEW dbo.vwAlimentos AS
SELECT
  id_alimento, nome_alimento, umidade, energia_kcal, energia_kj, proteina, lipideos, colesterol, carboidratos,
  fibra_alimentar, cinzas, calcio, magnesio, manganes, fosforo, ferro, sodio, potassio, cobre, zinco, retinol,
  tiamina, riboflavina, piridoxina, niacina, vitamina_C,
  CAST(preco_medio AS DECIMAL(10, 2)) AS preco_medio,
  CAST('TACO' AS VARCHAR(12))         AS fonte,
  CAST('BR' AS CHAR(2))               AS regiao,
  CAST(NULL AS NVARCHAR(255))         AS nome_original,
  CAST(NULL AS NVARCHAR(120))         AS categoria
FROM dbo.tbltacoNL
UNION ALL
SELECT
  id_alimento, nome_alimento, umidade, energia_kcal, energia_kj, proteina, lipideos, colesterol, carboidratos,
  fibra_alimentar, cinzas, calcio, magnesio, manganes, fosforo, ferro, sodio, potassio, cobre, zinco, retinol,
  tiamina, riboflavina, piridoxina, niacina, vitamina_C,
  preco_medio, fonte, regiao, nome_original, categoria
FROM dbo.alimentosExtra;
GO
