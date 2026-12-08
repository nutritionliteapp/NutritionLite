# NutritionLite

Nutrição simples e educativa para brasileiros: diário alimentar com foto do prato, análise de rótulos (selos da ANVISA, classificação NOVA, código de barras), cardápio semanal dentro do orçamento, Tabela TACO e a Salus, assistente com IA.

API Node.js/Express 5 + front-end estático, Azure SQL e Google Gemini. Instalável como app (PWA).

## Rodando localmente

```bash
npm install
cp .env.example .env      # preencha as variáveis (veja o arquivo)
npm run migrar            # cria as tabelas novas (diário, cardápio, foto, lembretes…)
npm start                 # ou: npm run dev (reinicia ao salvar)
```

Abra http://localhost:3000. Testes: `npm test`.

## Scripts

| Comando | O que faz |
|---|---|
| `npm start` / `npm run dev` | Sobe o servidor (o `dev` reinicia sozinho) |
| `npm run migrar` | Aplica as migrations 005+ ainda não aplicadas (idempotente) |
| `npm run segredo` | Gera um `JWT_SECRET` forte |
| `npm run vapid` | Gera as chaves dos lembretes por notificação |
| `npm test` | Roda a suíte (Jest) |

## Banco de dados

As migrations ficam em `migrations/` e **nunca rodam sozinhas**: a aplicação não cria tabelas. Sem a migration correspondente o recurso responde com uma mensagem clara (503), e o resto do site continua funcionando. Detalhes em [migrations/README.md](migrations/README.md).

Azure SQL serverless pausa quando fica ocioso: o app tenta reconectar por até 60 s ao acordar (`DB_RETRY_WINDOW_MS`).

## Base de alimentos

A **TACO** (597 alimentos do Brasil) é a base principal. Para ter mais alimentos e escolher a região, o projeto traz bases públicas já tratadas em `data/alimentos/`: **IBGE** (~1.770 alimentos e preparações do Brasil que a TACO não tem, com medidas caseiras), **USDA** (EUA, ~7.800) e **CIQUAL** (Europa, ~3.180). Licenças e citações em [data/alimentos/README.md](data/alimentos/README.md).

```bash
npm run migrar               # migration 009 (tabelas novas + view; a TACO não é alterada)
npm run importar:alimentos   # carrega as bases (pode repetir; usa transação)
```

A busca ignora acento, aceita as palavras em qualquer ordem ("bovina carne") e entende plural, gênero e nomes populares (macaxeira = mandioca).

## Tutorial do Salus (mascote)

O Salus ensina o site em dois formatos, ambos em `public/scripts/salus-guia.js` + `public/css/salus-guia.css` (só guardam no aparelho o que já foi visto, nada vai ao servidor):

- **Tutorial de início (7 passos):** abre sozinho **uma única vez por conta**, no primeiro acesso depois de criar a conta (a marcação usa o id do usuário no token). Ao fechar, a Salus avisa que dá para rever em Perfil → "Tutorial do Salus". Visitantes só veem se clicarem em "Ver como funciona" (ou `/?tutorial=1`).
- **Dica por área:** depois do tutorial, na 1ª vez em cada área (Diário, Rótulos, Cardápio…) um cartão curto destaca o campo certo da tela. O texto de cada área fica no objeto `DICAS` do script.
- **Rever a qualquer hora:** cartão "Tutorial do Salus" no Perfil (assistir de novo / rever as dicas) e botão de ajuda no canto da tela.

A **Salus IA** (chat) é a mesma assistente do WorkoutLite: persona e regras de segurança em `src/services/salusPersona.js` (idêntico ao do outro repositório) e, no chat, ela também recebe um resumo dos treinos recentes da pessoa (schema `treino.*`, só leitura).

O mascote é a imagem oficial em `public/imgs/salus/` (fundo removido, rosto sem olhos/boca) com as expressões desenhadas em SVG por cima, então muda de expressão e se mexe sem alterar o personagem. Para testar de novo como 1ª visita: `NLSalus.reiniciar()` no console.

## Publicar (checklist)

1. `NODE_ENV=production` e `PUBLIC_URL` com o endereço final (usado nas prévias de compartilhamento e nos e-mails).
2. `JWT_SECRET`: o servidor exige no mínimo 16 caracteres e avisa se tiver menos de 32. O recomendado é um segredo forte (`npm run segredo`); trocá-lo desloga todo mundo uma vez.
3. `CORS_ORIGINS` só com o seu domínio.
4. Variáveis do banco, `GEMINI_API_KEY` e e-mail (veja `.env.example`). O `.env` nunca vai para o git.
5. `npm run migrar` contra o banco de produção (faça backup antes).
6. Lembretes por notificação (opcional): `npm run vapid` e coloque as chaves no servidor.
7. Sirva por HTTPS: é obrigatório para instalar o app e para as notificações.
8. Entrar com Google/Facebook (opcional): crie as credenciais OAuth e preencha `GOOGLE_CLIENT_ID/SECRET` e `FACEBOOK_APP_ID/SECRET`. Cadastre como URI de redirecionamento `<PUBLIC_URL>/api/auth/social/google/callback` (e `.../facebook/callback`). Sem as chaves, o botão apenas avisa que não está disponível.

## Limites e custo de IA

- Visitantes: 5 usos/dia do chat e da TACO (`LIMITE_DIARIO_VISITANTE`).
- Usuários logados: teto diário de análises com IA por recurso (`LIMITE_IA_*`).
- Leitura por código de barras usa a base aberta Open Food Facts, sem IA e sem custo.

## Aviso

Conteúdo educativo. Metas, cardápios e notas de rótulos são estimativas e não substituem nutricionista ou médico. Política de privacidade em `/privacidade`.

## Reportar problema

A página `/reportar` (menu lateral, Perfil, rodapé da página inicial e login) envia um e-mail estruturado ao suporte por `POST /api/relatos`: tipo, mensagem, página de origem, navegador e a conta (se logada). Nada fica gravado no banco. Proteções: limite de 5 envios por hora por IP, campo-isca contra robôs, texto escapado e assunto de uma linha só. O destino é `SUPORTE_EMAIL` (padrão: nutritionliteapp@gmail.com).
