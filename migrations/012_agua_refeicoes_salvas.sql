/*
  Migration 012 — copos de água por dia e refeições salvas ("meu almoço de sempre")

  NÃO aplicar em produção sem autorização. Idempotente (pode rodar mais de uma vez).
  Aplicar com:  npm run migrar
  As duas tabelas são apagadas junto com a conta (ON DELETE CASCADE).
*/

IF OBJECT_ID('dbo.diarioAgua', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.diarioAgua (
    usuario_id INT  NOT NULL REFERENCES dbo.usuarios(id) ON DELETE CASCADE,
    data       DATE NOT NULL,
    copos      INT  NOT NULL DEFAULT 0,
    CONSTRAINT PK_diarioAgua PRIMARY KEY (usuario_id, data)
  );
END
GO

IF OBJECT_ID('dbo.refeicoesSalvas', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.refeicoesSalvas (
    id         INT IDENTITY(1,1) PRIMARY KEY,
    usuario_id INT           NOT NULL REFERENCES dbo.usuarios(id) ON DELETE CASCADE,
    nome       NVARCHAR(60)  NOT NULL,
    itens      NVARCHAR(MAX) NOT NULL,
    criado_em  DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_refeicoesSalvas_usuario ON dbo.refeicoesSalvas (usuario_id);
END
GO
