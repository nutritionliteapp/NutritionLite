/**
 * Pontuação de "popularidade" (0–100) dos alimentos das bases estrangeiras, para a busca mostrar primeiro o que as
 * pessoas realmente procuram ("Milk, whole" antes de "Milk, sheep"). Não é estatística de consumo: são regras sobre
 * o nome/categoria (nome simples, sem marca, sem item exótico) mais uma lista curta de alimentos básicos.
 */

const BASE = 50;

/** Quanto mais partes separadas por vírgula, mais específico (e menos procurado) o nome. */
const PONTOS_PARTES = [0, 24, 17, 8, 0, -6];

const NEGATIVOS_FORTES = [
  [/baby ?food|infant formula|toddler|strained|junior/i, -35],
  [/fast foods?|restaurant|school lunch|usda commodity|military|mcdonald|burger king|wendy|pizza hut|taco bell|kfc|domino|subway|applebee|denny|olive garden|arby|popeyes|chick-fil|little caesars|carl's jr|jack in the box/i, -30],
  [/\b(sheep|goat|buffalo|human|camel|mare|reindeer|whale|seal|moose|bear|caribou|deer|elk|bison|beaver|walrus|rabbit|horse|squirrel|opossum|raccoon|turtle|frog)\b/i, -14],
  [/alaska native|alaskan|native american|navajo|hopi|shoshone|apache|inuit/i, -35],
  [/[A-Z]{4,}/, -22], // MARCAS EM CAIXA ALTA (KELLOGG'S, PILLSBURY…)
  [/prepacked|sampled in|fast foods? restaurant/i, -12], // CIQUAL: industrializado / amostra regional
];

/** Cada ocorrência tira pouco; vários juntos indicam produto processado/derivado. */
const NEGATIVOS_LEVES = /imitation|substitute|dietetic|low[- ]sodium|reduced|light\b|fat[- ]free|nonfat|artificial|flavou?red|instant|dehydrated|dried|powder|mix\b|canned|frozen|concentrate|prepared|unprepared|from dry|reconstituted|fortified|with added|formulated|sweetened|drained|solids and liquids|commercial|ready-to|ready to|made from|made with|stuffed|breaded|battered|nfs|style\b|restaurant|puree|pureed|paste|extract|syrup|spread|sauce|gravy|dessert|topping/gi;

const POSITIVOS = [
  [/\(average( food)?\)/i, 14], // CIQUAL: "Bread (average)" é o alimento genérico
  [/\braw\b/i, 6],
  [/\bcooked\b/i, 4],
  [/\bwhole\b/i, 3],
  [/\bfresh\b/i, 2],
  [/\bplain\b/i, 3],
  [/\bboiled|\broasted|\bgrilled|\bbaked/i, 2],
];

const CATEGORIAS = [
  [/^baby foods?$/i, -35],
  [/^fast foods?$/i, -30],
  [/^restaurant foods?$/i, -30],
  [/^meals?, entrees?, and side dishes$/i, -10],
  [/^snacks$/i, -6],
  [/^sweets$/i, -4],
  [/^american indian\/alaska native foods$/i, -35],
];

/**
 * Alimentos básicos: o 1º que casar com a regra recebe +bônus (comparados com o nome em inglês).
 * Lista curta e conferida na base; dá o desempate que as regras acima não conseguem.
 */
const BASICOS = [
  /^Milk, whole, 3\.25% milkfat/i, /^Milk, reduced fat, fluid, 2% milkfat/i, /^Milk, nonfat, fluid/i, /^Milk, whole, UHT/i, /^Milk, skimmed, UHT/i,
  /^Egg, whole, raw, fresh$/i, /^Egg, whole, cooked, hard-boiled$/i,
  /^Rice, white, long-grain, regular, enriched, cooked$/i, /^Rice, brown, long-grain, cooked$/i, /^Rice, white, long-grain, regular, raw, enriched$/i,
  /^Bread, white, commercially prepared$/i, /^Bread, whole-wheat, commercially prepared$/i, /^Bread \(average\)$/i,
  /^Chicken, broilers or fryers, breast, meat only, cooked, roasted$/i, /^Chicken, broilers or fryers, breast, meat only, raw$/i,
  /^Chicken, broilers or fryers, thigh, meat only, cooked, roasted$/i, /^Chicken, breast, without skin, (raw|cooked)$/i,
  /^Beef, ground, 80% lean meat \/ 20% fat, raw$/i, /^Beef, ground, 85% lean meat \/ 15% fat, raw$/i, /^Beef, ground, 90% lean meat \/ 10% fat, raw$/i,
  /^Pork, fresh, loin, whole, separable lean and fat, raw$/i, /^Fish, salmon, Atlantic, farmed, raw$/i, /^Fish, tuna, light, canned in water, drained solids$/i,
  /^Bananas, raw$/i, /^Apples, raw, with skin/i, /^Oranges, raw, all commercial varieties$/i, /^Strawberries, raw$/i, /^Grapes, red or green \(European type, such as Thompson seedless\), raw$/i,
  /^Avocados, raw, all commercial varieties$/i, /^Tomatoes, red, ripe, raw, year round average$/i, /^Potatoes, flesh and skin, raw$/i, /^Potatoes, baked, flesh and skin, without salt$/i,
  /^Carrots, raw$/i, /^Broccoli, raw$/i, /^Onions, raw$/i, /^Lettuce, cos or romaine, raw$/i, /^Spinach, raw$/i, /^Cucumber, with peel, raw$/i,
  /^Cheese, cheddar$/i, /^Cheese, mozzarella, whole milk$/i, /^Cheese, parmesan, hard$/i, /^Yogurt, plain, whole milk, 8 grams protein per 8 ounce$/i, /^Yogurt, plain, low fat/i,
  /^Butter, salted$/i, /^Oil, olive, salad or cooking$/i, /^Sugars, granulated$/i, /^Salt, table$/i, /^Honey$/i,
  /^Pasta, cooked, enriched, without added salt$/i, /^Spaghetti, cooked, enriched, without added salt$/i, /^Oats$/i, /^Beans, black, mature seeds, cooked, boiled, without salt$/i,
  /^Lentils, mature seeds, cooked, boiled, without salt$/i, /^Chickpeas \(garbanzo beans, bengal gram\), mature seeds, cooked, boiled, without salt$/i,
  /^Tofu, raw, firm, prepared with calcium sulfate$/i, /^Nuts, almonds$/i, /^Peanut butter, smooth style, (with|without) salt$/i, /^Peanut butter, smooth style/i, /^Peanuts, all types, raw$/i,
  /^Beverages, coffee, brewed, prepared with tap water$/i, /^Beverages, tea, black, brewed, prepared with tap water$/i, /^Beverages, water, tap, drinking/i,
  /^Cheese, cheddar( \(Includes foods for USDA's Food Distribution Program\))?$/i, /^Oats( \(Includes foods for USDA's Food Distribution Program\))?$/i,
  /^Pizza, cheese topping, regular crust, frozen, cooked$/i, /^Fish, salmon, Atlantic, (farmed|wild), (raw|cooked, dry heat)$/i,
  /^Wheat flour, white, all-purpose, enriched, bleached$/i, /^Corn, sweet, yellow, raw$/i,
  // CIQUAL (Europa)
  /^Bread, wheat, French bread, baguette/i, /^Rice, white, cooked/i, /^Rice, brown, cooked/i, /^Pasta, cooked/i, /^Potato, cooked, boiled/i,
  /^Egg, (raw|hard-boiled)$/i, /^Rice, cooked, unsalted$/i, /^Dried pasta, cooked, unsalted$/i, /^Potato, boiled\/cooked in water$/i, /^Cheese, Emmental/i, /^Yogurt, plain/i, /^Banana, pulp, raw$/i, /^Apple, pulp and peel, raw$/i,
  /^Orange, pulp, raw$/i, /^Tomato, raw$/i, /^Carrot, raw$/i, /^Olive oil/i, /^Butter, 82% fat, unsalted$/i, /^Sugar, white$/i,
];

function pontuar({ nome, categoria, temMedidas }) {
  const n = String(nome || '').replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/i, '');
  let p = BASE;
  const partes = n.split(',').length;
  p += PONTOS_PARTES[Math.min(partes, PONTOS_PARTES.length) - 1] ?? PONTOS_PARTES[PONTOS_PARTES.length - 1];
  for (const [re, pts] of POSITIVOS) if (re.test(n)) p += pts;
  for (const [re, pts] of NEGATIVOS_FORTES) if (re.test(n)) p += pts;
  p -= Math.min(16, 4 * (n.match(NEGATIVOS_LEVES) || []).length);
  for (const [re, pts] of CATEGORIAS) if (re.test(String(categoria || ''))) p += pts;
  if (temMedidas) p += 3;
  if (BASICOS.some((re) => re.test(n))) p += 40;
  return Math.max(0, Math.min(100, Math.round(p)));
}

module.exports = { pontuar, BASICOS };
