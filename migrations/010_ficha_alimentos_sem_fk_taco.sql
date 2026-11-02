/*
  Migration 010 — fichas com alimentos de qualquer base (TACO, IBGE, USDA, CIQUAL)

  A fichaAlimentos.alimento_id tinha uma chave estrangeira para tbltacoNL, o que só aceitava alimentos da TACO.
  Com as bases extras (migration 009) a ficha precisa aceitar os ids delas (IBGE..., US..., EU...).
  A integridade continua garantida pelo aplicativo: antes de gravar, a ficha confere cada alimento na view
  dbo.vwAlimentos e responde 404 se não existir. Nenhum dado é alterado ou apagado.

  NÃO aplicar em produção sem autorização. Idempotente. Aplicar com:  npm run migrar
*/

IF EXISTS (
  SELECT 1 FROM sys.foreign_keys
  WHERE name = 'FK_fichaAlimentos_tbltacoNL' AND parent_object_id = OBJECT_ID('dbo.fichaAlimentos')
)
  ALTER TABLE dbo.fichaAlimentos DROP CONSTRAINT FK_fichaAlimentos_tbltacoNL;
GO
