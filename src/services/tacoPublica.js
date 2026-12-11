/**
 * Alimentos da TACO para as páginas públicas (/alimentos e /alimento/...), lidos do arquivo do projeto.
 * Não usa o banco: robô de busca não acorda o Azure nem gasta a cota de ninguém.
 */
const fs = require('fs');
const path = require('path');

const ARQUIVO = path.join(__dirname, '..', '..', 'documents', 'tbltacoNL.csv');

/* A planilha original veio sem acentos; estas são as palavras comuns dos nomes. */
const ACENTOS = {
  acucar: 'açúcar', agua: 'água', alcool: 'álcool', alface: 'alface', amendoa: 'amêndoa', brocolis: 'brócolis',
  cafe: 'café', camarao: 'camarão', cha: 'chá', feijao: 'feijão', file: 'filé', linguica: 'linguiça', limao: 'limão',
  maca: 'maçã', macarrao: 'macarrão', mamao: 'mamão', manjericao: 'manjericão', maracuja: 'maracujá', melao: 'melão',
  oleo: 'óleo', pao: 'pão', pequi: 'pequi', pessego: 'pêssego', po: 'pó', pre: 'pré', pure: 'purê', requeijao: 'requeijão',
  salmao: 'salmão', semola: 'sêmola', acai: 'açaí', acerola: 'acerola', abobora: 'abóbora', agriao: 'agrião',
  almeirao: 'almeirão', polvilho: 'polvilho', quibe: 'quibe', file_mignon: 'filé mignon', graos: 'grãos', grao: 'grão',
  integral: 'integral', logurte: 'iogurte', mandioca: 'mandioca', maionese: 'maionese', virgula: 'vírgula',
  jilo: 'jiló', cara: 'cará', mocoto: 'mocotó', pacoca: 'paçoca', pamonha: 'pamonha', coracao: 'coração',
  figado: 'fígado', lingua: 'língua', musculo: 'músculo', file_de: 'filé de', contra: 'contra',
  acafrao: 'açafrão', acaraje: 'acarajé', acem: 'acém', almondegas: 'almôndegas', baiao: 'baião', cabeca: 'cabeça',
  caja: 'cajá', cascao: 'cascão', cupuacu: 'cupuaçu', dende: 'dendê', dietetico: 'dietético', fecula: 'fécula',
  fuba: 'fubá', frances: 'francês', gluten: 'glúten', guarana: 'guaraná', hamburguer: 'hambúrguer', infusao: 'infusão',
  isotonica: 'isotônica', italia: 'Itália', jamelao: 'jamelão', jucara: 'juçara', lactea: 'láctea', linhaca: 'linhaça',
  lipideos: 'lipídeos', macauba: 'macaúba', manicoba: 'maniçoba', mingnon: 'mignon', nespera: 'néspera', pacova: 'pacová',
  parmesao: 'parmesão', pe: 'pé', pescoco: 'pescoço', pinhao: 'pinhão', ponca: 'poncã', quimico: 'químico', rucula: 'rúcula',
  salpicao: 'salpicão', saute: 'sauté', soluvel: 'solúvel', tacaca: 'tacacá', tremoco: 'tremoço', tucuma: 'tucumã',
  tucunare: 'tucunaré', vatapa: 'vatapá', zelandia: 'Zelândia', instantaneo: 'instantâneo', biologico: 'biológico',
  coxao: 'coxão',
};

function nomeBonito(nome) {
  const texto = String(nome || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return texto
    .split(' ')
    .map((p) => {
      const chave = p.toLowerCase();
      if (!Object.hasOwn(ACENTOS, chave)) return p;
      const certo = ACENTOS[chave];
      return p[0] === p[0].toUpperCase() ? certo[0].toUpperCase() + certo.slice(1) : certo;
    })
    .join(' ');
}

const semAcento = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (nome) => semAcento(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** "2,6" → 2.6; "NA", "Tr", "*" e vazio → null (não é zero). */
function numero(v) {
  const s = String(v ?? '').trim();
  if (!/^-?\d+([.,]\d+)?$/.test(s)) return null;
  return Number(s.replace(',', '.'));
}

let cache = null;
function carregar() {
  if (cache) return cache;
  // cada linha é "id<TAB>nome<TAB>..." com bytes nulos intercalados (exportação em UTF-16 dentro de CSV)
  const texto = fs.readFileSync(ARQUIVO).toString('latin1').replace(/\0/g, '');
  const lista = [];
  const porSlug = new Map();
  for (const linha of texto.split(/\r?\n/).slice(1)) {
    const c = linha.replace(/^"|"$/g, '').split('\t');
    if (c.length < 18 || !c[1]) continue;
    const kcal = numero(c[3]);
    if (kcal === null) continue; // sem energia não há o que mostrar
    const nome = nomeBonito(c[1]);
    let s = slug(nome);
    if (porSlug.has(s)) s = `${s}-${c[0].trim()}`;
    const alimento = {
      slug: s,
      nome,
      kcal,
      proteina: numero(c[5]),
      gordura: numero(c[6]),
      carboidratos: numero(c[8]),
      fibra: numero(c[9]),
      calcio: numero(c[11]),
      ferro: numero(c[15]),
      sodio: numero(c[16]),
    };
    porSlug.set(s, alimento);
    lista.push(alimento);
  }
  lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  cache = { lista, porSlug };
  return cache;
}

/** Alimentos parecidos: os que começam com a mesma palavra. */
function parecidos(alimento, limite = 8) {
  const primeira = alimento.slug.split('-')[0];
  return carregar().lista.filter((a) => a.slug !== alimento.slug && a.slug.split('-')[0] === primeira).slice(0, limite);
}

module.exports = { carregar, parecidos, nomeBonito, slug, numero };
