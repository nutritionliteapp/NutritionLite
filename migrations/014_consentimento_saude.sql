/*
  Migration 014 — data do consentimento para dados de saúde

  A LGPD (art. 11, I) pede consentimento específico para dados de saúde (peso, medidas, alergias, dieta).
  O cadastro passou a exigir a caixa de aceite; esta coluna guarda QUANDO a pessoa aceitou, como prova.
  Contas antigas ficam com NULL (não inventamos um aceite que não houve).

  NÃO aplicar em produção sem autorização. Idempotente (pode rodar mais de uma vez).
  Aplicar com:  npm run migrar
*/

IF COL_LENGTH('dbo.usuarios', 'consentimento_saude_em') IS NULL
BEGIN
  ALTER TABLE dbo.usuarios ADD consentimento_saude_em DATETIME2 NULL;
END
GO
