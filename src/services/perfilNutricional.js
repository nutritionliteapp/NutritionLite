/**
 * Perfil nutricional: cálculos puros (IMC, faixa de peso, energia, água, progresso, conquistas)
 * e a validação das preferências alimentares. Sem banco aqui: o controller busca os dados e chama estas funções.
 * Tudo é ESTIMATIVA EDUCATIVA, não diagnóstico nem prescrição.
 */
const { calcularSequencia } = require('./metasDiarias');

/** Restrições que a pessoa pode marcar (chave estável + texto que vai para a tela e para a IA). */
const RESTRICOES = Object.freeze({
  vegetariano: 'vegetariano (sem carnes)',
  vegano: 'vegano (sem nenhum alimento de origem animal)',
  sem_lactose: 'sem lactose',
  sem_gluten: 'sem glúten',
  sem_ovo: 'sem ovo',
  sem_frutos_do_mar: 'sem peixes e frutos do mar',
  sem_amendoim: 'sem amendoim e castanhas',
});
const CHAVES_RESTRICOES = Object.freeze(Object.keys(RESTRICOES));

const ML_POR_COPO = 250;
const ML_AGUA_POR_KG = 35;

const numero = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const arred = (n, casas = 1) => Math.round(n * 10 ** casas) / 10 ** casas;

/** IMC com a classificação da OMS para adultos. Menores de 18 anos usam curvas próprias: não classificamos. */
function calcularImc({ peso, altura, idade } = {}) {
  const kg = numero(peso);
  const cm = numero(altura);
  if (!kg || !cm || kg < 20 || kg > 400 || cm < 100 || cm > 250) return null;
  const m = cm / 100;
  const valor = arred(kg / (m * m), 1);
  const anos = numero(idade);
  const adulto = anos === null || anos >= 18;

  let categoria = null;
  if (adulto) {
    if (valor < 18.5) categoria = 'Abaixo do peso';
    else if (valor < 25) categoria = 'Peso adequado';
    else if (valor < 30) categoria = 'Sobrepeso';
    else if (valor < 35) categoria = 'Obesidade grau I';
    else if (valor < 40) categoria = 'Obesidade grau II';
    else categoria = 'Obesidade grau III';
  }
  return {
    valor,
    categoria,
    adulto,
    faixa_saudavel_kg: adulto ? [arred(18.5 * m * m, 1), arred(24.9 * m * m, 1)] : null,
  };
}

/** Relação cintura/estatura: abaixo de 0,5 é a referência mais usada. Só com cintura e altura. */
function relacaoCinturaAltura(cinturaCm, alturaCm) {
  const c = numero(cinturaCm);
  const a = numero(alturaCm);
  if (!c || !a || c < 40 || c > 250 || a < 100) return null;
  const valor = arred(c / a, 2);
  return { valor, adequada: valor < 0.5 };
}

/** Taxa metabólica basal (Mifflin-St Jeor) e gasto do dia com o nível de atividade. Mesma base de calcularMetas. */
function calcularEnergia({ peso, altura, idade, sexo, nivel_atividade: atividade } = {}) {
  const kg = numero(peso);
  const cm = numero(altura);
  const anos = numero(idade);
  if (!kg || !cm || !anos || kg < 20 || kg > 400 || cm < 100 || cm > 250 || anos < 10 || anos > 110) return null;
  const letra = String(sexo || '').toUpperCase();
  const termo = letra === 'M' ? 5 : letra === 'F' ? -161 : -78;
  const fatores = { sedentario: 1.2, leve: 1.375, moderado: 1.55, intenso: 1.725 };
  const fator = Object.hasOwn(fatores, atividade) ? fatores[atividade] : 1.4;
  const tmb = 10 * kg + 6.25 * cm - 5 * anos + termo;
  return { tmb: Math.round(tmb), gasto_kcal: Math.round(tmb * fator) };
}

/** Meta de água do dia: 35 ml por kg, em múltiplos de 50 ml, entre 1,5 e 4 litros. */
function metaDeAgua(peso) {
  const kg = numero(peso);
  if (!kg || kg < 20 || kg > 400) return null;
  const ml = Math.min(4000, Math.max(1500, Math.round((kg * ML_AGUA_POR_KG) / 50) * 50));
  return { ml, copos: Math.round(ml / ML_POR_COPO), ml_por_copo: ML_POR_COPO };
}

/** Quanto do caminho até o peso alvo já foi percorrido (0 a 100) e quanto falta. */
function progressoDePeso({ inicial, atual, alvo }) {
  const i = numero(inicial);
  const a = numero(atual);
  const t = numero(alvo);
  if (a === null) return null;
  const base = { inicial: i, atual: a, alvo: t, falta_kg: null, progresso_pct: null, direcao: null };
  if (t === null) return base;
  base.falta_kg = arred(Math.abs(a - t), 1);
  const origem = i === null ? a : i;
  if (origem === t) {
    base.progresso_pct = a === t ? 100 : null;
    return base;
  }
  base.direcao = t < origem ? 'perder' : 'ganhar';
  const feito = base.direcao === 'perder' ? origem - a : a - origem;
  base.progresso_pct = Math.max(0, Math.min(100, Math.round((feito / Math.abs(origem - t)) * 100)));
  return base;
}

/** Maior sequência de dias seguidos com registro em toda a lista. @param {string[]} datas AAAA-MM-DD */
function melhorSequencia(datas = []) {
  const unicas = [...new Set(datas)].sort();
  let melhor = 0;
  let atual = 0;
  let anterior = null;
  for (const d of unicas) {
    const t = Date.parse(`${d}T00:00:00Z`);
    atual = anterior !== null && t - anterior === 86400000 ? atual + 1 : 1;
    if (atual > melhor) melhor = atual;
    anterior = t;
  }
  return melhor;
}

/**
 * Resumo do diário: dias com registro, sequência atual e melhor, média dos últimos 7 dias COM registro.
 * @param {{data:string, kcal:number, proteina:number, itens:number}[]} porDia uma linha por dia
 */
function resumirAtividade(porDia = [], hoje) {
  const datas = porDia.map((d) => d.data);
  const limite = new Date(`${hoje}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 29);
  const corte30 = limite.toISOString().slice(0, 10);
  const corte7 = new Date(`${hoje}T00:00:00Z`);
  corte7.setUTCDate(corte7.getUTCDate() - 6);
  const c7 = corte7.toISOString().slice(0, 10);

  const ultimos7 = porDia.filter((d) => d.data >= c7 && d.data <= hoje && Number(d.kcal) > 0);
  const media = (campo) => (ultimos7.length ? Math.round(ultimos7.reduce((s, d) => s + Number(d[campo] || 0), 0) / ultimos7.length) : null);

  return {
    dias_total: new Set(datas).size,
    dias_30: datas.filter((d) => d >= corte30 && d <= hoje).length,
    sequencia_atual: calcularSequencia(datas, hoje),
    melhor_sequencia: melhorSequencia(datas),
    total_itens: porDia.reduce((s, d) => s + Number(d.itens || 0), 0),
    media_kcal_7d: media('kcal'),
    media_proteina_7d: media('proteina'),
    dias_media_7d: ultimos7.length,
  };
}

/** Conquistas derivadas dos dados (nada é guardado: some e volta junto com o histórico). */
function calcularConquistas({ atividade, perfilCompleto, temFicha, temMetaDePeso, temPreferencias, diasDeAgua }) {
  const a = atividade || {};
  const marcos = [
    ['primeiro-registro', 'Primeiro registro', 'Anotou a primeira refeição no diário.', a.total_itens > 0, null],
    ['tres-dias', '3 dias seguidos', 'Registrou a alimentação por 3 dias seguidos.', a.melhor_sequencia >= 3, [Math.min(a.melhor_sequencia || 0, 3), 3]],
    ['uma-semana', 'Semana completa', 'Registrou a alimentação por 7 dias seguidos.', a.melhor_sequencia >= 7, [Math.min(a.melhor_sequencia || 0, 7), 7]],
    ['um-mes', 'Mês de constância', 'Registrou a alimentação por 30 dias seguidos.', a.melhor_sequencia >= 30, [Math.min(a.melhor_sequencia || 0, 30), 30]],
    ['dez-dias', '10 dias no diário', 'Tem 10 dias diferentes com registro.', a.dias_total >= 10, [Math.min(a.dias_total || 0, 10), 10]],
    ['perfil-completo', 'Perfil completo', 'Preencheu peso, altura, idade, sexo e atividade.', Boolean(perfilCompleto), null],
    ['primeira-ficha', 'Primeira ficha', 'Criou uma ficha alimentar.', Boolean(temFicha), null],
    ['meta-de-peso', 'Meta definida', 'Escolheu um peso alvo.', Boolean(temMetaDePeso), null],
    ['preferencias', 'Preferências em dia', 'Contou do que gosta e do que evita.', Boolean(temPreferencias), null],
    ['hidratado', 'Bem hidratado', 'Registrou água em 7 dias.', diasDeAgua >= 7, [Math.min(diasDeAgua || 0, 7), 7]],
  ];
  return marcos.map(([id, titulo, descricao, conquistada, prog]) => ({
    id, titulo, descricao, conquistada: Boolean(conquistada),
    progresso: !conquistada && prog ? { atual: prog[0], total: prog[1] } : null,
  }));
}

/** Quanto do perfil está preenchido, e o que falta (nada de nota: só um empurrão útil). */
function calcularCompletude(d) {
  const itens = [
    ['peso', 'Peso', numero(d.peso) !== null],
    ['altura', 'Altura', numero(d.altura) !== null],
    ['idade', 'Idade', numero(d.idade) !== null],
    ['sexo', 'Sexo', Boolean(d.sexo)],
    ['atividade', 'Rotina de exercícios', Boolean(d.nivel_atividade)],
    ['objetivo', 'Objetivo', Boolean(d.objetivo)],
    ['peso-alvo', 'Peso alvo', numero(d.peso_alvo) !== null],
    ['preferencias', 'Preferências alimentares', Boolean(d.temPreferencias)],
  ];
  const feitos = itens.filter((i) => i[2]).length;
  return {
    pct: Math.round((feitos / itens.length) * 100),
    faltando: itens.filter((i) => !i[2]).map((i) => ({ id: i[0], texto: i[1] })),
  };
}

/** Tira espaços, quebras de linha e caracteres de controle de um texto livre. */
function limparTexto(valor, max) {
  if (valor === undefined || valor === null) return '';
  return String(valor).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Valida o corpo do PUT de preferências. Devolve { ok, valores } ou { ok:false, mensagem }.
 * Campo ausente = não mexe; campo vazio = apaga.
 */
function validarPreferencias(corpo = {}) {
  const valores = {};
  if (Object.hasOwn(corpo, 'restricoes')) {
    if (!Array.isArray(corpo.restricoes)) return { ok: false, mensagem: 'Restrições devem ser uma lista.' };
    const unicas = [...new Set(corpo.restricoes.map((r) => String(r)))];
    if (unicas.some((r) => !CHAVES_RESTRICOES.includes(r))) return { ok: false, mensagem: 'Há uma restrição que não existe na lista.' };
    valores.restricoes = unicas.join(',') || null;
  }
  if (Object.hasOwn(corpo, 'alergias')) valores.alergias = limparTexto(corpo.alergias, 300) || null;
  if (Object.hasOwn(corpo, 'nao_gosto')) valores.nao_gosto = limparTexto(corpo.nao_gosto, 300) || null;
  if (Object.hasOwn(corpo, 'refeicoes_dia')) {
    const n = numero(corpo.refeicoes_dia);
    if (corpo.refeicoes_dia !== '' && corpo.refeicoes_dia !== null && (n === null || !Number.isInteger(n) || n < 1 || n > 8)) {
      return { ok: false, mensagem: 'Refeições por dia: use um número de 1 a 8.' };
    }
    valores.refeicoes_dia = n === null ? null : n;
  }
  if (Object.hasOwn(corpo, 'cintura_cm')) {
    const n = numero(corpo.cintura_cm);
    if (corpo.cintura_cm !== '' && corpo.cintura_cm !== null && (n === null || n < 40 || n > 250)) {
      return { ok: false, mensagem: 'Cintura: use um valor entre 40 e 250 cm.' };
    }
    valores.cintura_cm = n === null ? null : arred(n, 1);
  }
  return { ok: true, valores };
}

/** Linha do banco → o que a tela usa (restrições viram lista de chaves). */
function lerPreferencias(linha) {
  if (!linha) return { restricoes: [], alergias: '', nao_gosto: '', refeicoes_dia: null, cintura_cm: null, definidas: false };
  return {
    restricoes: String(linha.restricoes || '').split(',').filter((r) => CHAVES_RESTRICOES.includes(r)),
    alergias: linha.alergias || '',
    nao_gosto: linha.nao_gosto || '',
    refeicoes_dia: linha.refeicoes_dia === null || linha.refeicoes_dia === undefined ? null : Number(linha.refeicoes_dia),
    cintura_cm: linha.cintura_cm === null || linha.cintura_cm === undefined ? null : Number(linha.cintura_cm),
    definidas: true,
  };
}

/**
 * Frase para a IA (chat e cardápio). Texto livre entra como DADO entre aspas, nunca como instrução.
 * Devolve '' quando não há nada a dizer.
 */
function textoParaIa(prefs) {
  if (!prefs) return '';
  const partes = [];
  if (prefs.restricoes && prefs.restricoes.length) partes.push(prefs.restricoes.map((r) => RESTRICOES[r]).join('; '));
  if (prefs.alergias) partes.push(`alergias ou intolerâncias informadas (respeitar sempre): "${limparTexto(prefs.alergias, 300)}"`);
  if (prefs.nao_gosto) partes.push(`alimentos de que não gosta (evitar): "${limparTexto(prefs.nao_gosto, 300)}"`);
  return partes.join('. ');
}

module.exports = {
  RESTRICOES,
  CHAVES_RESTRICOES,
  ML_POR_COPO,
  calcularImc,
  relacaoCinturaAltura,
  calcularEnergia,
  metaDeAgua,
  progressoDePeso,
  melhorSequencia,
  resumirAtividade,
  calcularConquistas,
  calcularCompletude,
  validarPreferencias,
  lerPreferencias,
  textoParaIa,
  limparTexto,
};
