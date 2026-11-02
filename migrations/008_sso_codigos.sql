/*
  Migration 008 — "Entrar com NutritionLite" (apps parceiros, como o WorkoutLite)

  Códigos de uso único, válidos por 2 minutos, que o app parceiro troca pela sessão dele.
  Só o hash SHA-256 do código fica no banco. A FK em cascata apaga os códigos junto com a conta.

  NÃO aplicar em produção sem autorização. Idempotente. Aplicar com:  npm run migrar
*/

IF OBJECT_ID('dbo.ssoCodigos', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.ssoCodigos (
    codigo_hash  CHAR(64)     NOT NULL PRIMARY KEY,
    usuario_id   INT          NOT NULL,
    app          VARCHAR(40)  NOT NULL,
    expira_em    DATETIME2    NOT NULL,
    criado_em    DATETIME2    NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ssoCodigos_usuario FOREIGN KEY (usuario_id) REFERENCES dbo.usuarios(id) ON DELETE CASCADE
  );
  CREATE INDEX IX_ssoCodigos_expira ON dbo.ssoCodigos(expira_em);
END
GO
