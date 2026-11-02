# Bases de alimentos extras

Além da **TACO** (que fica na tabela `tbltacoNL`, 597 alimentos do Brasil), o NutritionLite traz mais três bases públicas.
Os arquivos desta pasta são o resultado já tratado (gerado uma vez; não precisam ser baixados de novo para usar o app).

| Arquivo | Região | Fonte | Alimentos | Licença / citação |
|---|---|---|---|---|
| `ibge.json` | Brasil | IBGE, Pesquisa de Orçamentos Familiares 2008-2009 (composição + medidas caseiras) | ~1.770 (sem repetir a TACO) | Arquivos públicos do IBGE; citar a fonte |
| `usda.json` | EUA | USDA FoodData Central, **SR Legacy** (abr/2018) | 7.793 | Domínio público (CC0) |
| `ciqual.json` | Europa | **ANSES-CIQUAL 2020** (França) | ~3.180 | Licence Ouverte Etalab; citar ANSES |

A tela TACO mostra a fonte da região escolhida logo abaixo da tabela.

## Como entram no banco

```bash
npm run migrar               # cria dbo.alimentosExtra, dbo.medidasCaseiras e a view dbo.vwAlimentos (migration 009)
npm run importar:alimentos   # carrega os JSON (pode rodar de novo: cada base é substituída por inteiro, em transação)
```

`npm run importar:alimentos -- --simular` só mostra as quantidades. A `tbltacoNL` nunca é alterada.
Sem a migration, o app continua funcionando só com a TACO e esconde o seletor de região.

## Formato dos JSON

`{ fonte, regiao, licenca, colunas, itens: [{ id, n, o?, c, k, m }], medidasTaco? }`

- `id`: `IBGE<código>-<preparo>`, `US<fdc_id>` ou `EU<código>` (nunca colide com os números da TACO).
- `n`: nome; `o`: nome original (francês, no CIQUAL); `c`: categoria.
- `k`: nutrientes por 100 g, na ordem de `colunas` (as mesmas colunas da `tbltacoNL`); `null` = não informado.
- `m`: medidas caseiras `[descrição, gramas]` ("Colher de sopa", 25).
- `medidasTaco` (só no IBGE): medidas que o IBGE liga a alimentos da TACO, por id da TACO.

## Como foram gerados

Scripts em `scripts/dados-alimentos/` (cada um explica onde baixar o arquivo original):

- `gerar-usda.js`, `gerar-ciqual.js`: conversão direta dos arquivos oficiais (CSV e XML).
- `gerar-ibge.js`: lê as planilhas do IBGE e **compara com a TACO do banco** para não repetir alimento
  (mesmos macros copiados da TACO, referência do IBGE = alimento da TACO, ou nome quase igual com calorias próximas).
  Quando é o mesmo alimento, descarta o do IBGE e passa as medidas caseiras dele para o da TACO.
  Controle de qualidade: sem energia, ou proteína+gordura+carboidrato acima de 110 g/100 g, não entra.
- CIQUAL: quando a energia não vem publicada (vários sucos e bebidas), é calculada pelo Reg. UE 1169/2011 (anexo XIV).

Não foi usada a TBCA (USP): o site não traz licença de reuso nem arquivo para download.
