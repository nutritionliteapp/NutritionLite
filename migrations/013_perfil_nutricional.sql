/*
  Migration 013 — preferências alimentares e medidas extras do perfil

  Guarda o que ajuda o cardápio e a Salus a respeitar a pessoa: restrições (vegetariano, sem lactose...),
  alergias, alimentos de que não gosta, quantas refeições faz por dia e a medida da cintura.
  São dados de saúde (sensíveis na LGPD): a pessoa informa porque quer, pode apagar a qualquer momento,
  e a linha é apagada junto com a conta (ON DELETE CASCADE).

  NÃO aplicar em produção sem autorização. Idempotente (pode rodar mais de uma vez).
  Aplicar com:  npm run migrar
*/

IF OBJECT_ID('dbo.perfilNutricional', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.perfilNutricional (
    usuario_id     INT           NOT NULL PRIMARY KEY REFERENCES dbo.usuarios(id) ON DELETE CASCADE,
    restricoes     VARCHAR(200)  NULL,      -- chaves separadas por vírgula (ex.: 'vegetariano,sem_lactose')
    alergias       NVARCHAR(300) NULL,
    nao_gosto      NVARCHAR(300) NULL,
    refeicoes_dia  TINYINT       NULL,
    cintura_cm     DECIMAL(5,1)  NULL,
    atualizado_em  DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
  );
END
GO
