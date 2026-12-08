/**
 * Preparação do Jest: a suíte não pode depender do .env de quem a roda.
 * Sem JWT_SECRET (computador limpo, GitHub Actions, agentes na nuvem) alguns testes assinavam o token com um
 * segredo e o servidor verificava com outro, e davam 401. Aqui entra um segredo SÓ DE TESTE, quando não há nenhum.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'segredo-so-de-teste-com-mais-de-32-caracteres';
