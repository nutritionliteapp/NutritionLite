/*
  Migration 015 — lembretes por e-mail (conta sem confirmar / parada há 7 dias)

  aceita_lembretes: 1 por padrão; vira 0 quando a pessoa clica em "parar de receber".
  lembrete_enviado_em / lembretes_enviados: limite de 1 lembrete por semana e 3 no total.

  NÃO aplicar em produção sem autorização. Idempotente (pode rodar mais de uma vez).
  Aplicar com:  npm run migrar
*/

IF COL_LENGTH('dbo.usuarios', 'aceita_lembretes') IS NULL
BEGIN
  ALTER TABLE dbo.usuarios ADD aceita_lembretes BIT NOT NULL CONSTRAINT DF_usuarios_aceita_lembretes DEFAULT 1;
END
GO

IF COL_LENGTH('dbo.usuarios', 'lembrete_enviado_em') IS NULL
BEGIN
  ALTER TABLE dbo.usuarios ADD lembrete_enviado_em DATETIME2 NULL;
END
GO

IF COL_LENGTH('dbo.usuarios', 'lembretes_enviados') IS NULL
BEGIN
  ALTER TABLE dbo.usuarios ADD lembretes_enviados INT NOT NULL CONSTRAINT DF_usuarios_lembretes_enviados DEFAULT 0;
END
GO
