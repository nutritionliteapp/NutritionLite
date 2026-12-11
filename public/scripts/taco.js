// Script para página TACO - busca em backend
// Comportamento: debounce 500ms, indicador de loading, mensagem quando vazio, renderiza cartões na porção escolhida.
// Visitante (sem login): cota diária de consultas (o servidor conta e informa o saldo).
// Logado: consultas ilimitadas.

const searchInput = document.getElementById('searchInput');
const foodList = document.getElementById('foodList');
const loadingState = document.getElementById('loadingState');
const emptyState = document.getElementById('emptyState');
const initialState = document.getElementById('initialState');
const ordemBar = document.getElementById('ordemBar');
const porcaoSelect = document.getElementById('porcaoSelect');
const contagem = document.getElementById('contagem');
let ultimos = [];
let ordem = 'relevancia';
const limiteInfo = document.getElementById('limiteInfo');

let debounceTimer = null;
let cotaEsgotada = false;
let regiao = 'BR';

// Quem criou cada base (citação exigida pelas licenças) e o que ela cobre.
const FONTES_DA_REGIAO = {
    BR: 'Fontes: TACO (NEPA/Unicamp, 4ª ed.) e IBGE, Pesquisa de Orçamentos Familiares 2008-2009. Valores por 100 g.',
    US: 'Fonte: USDA FoodData Central, SR Legacy (domínio público). Valores por 100 g; nomes em inglês.',
    EU: 'Fonte: ANSES-CIQUAL 2020, tabela francesa de composição de alimentos (Licence Ouverte). Valores por 100 g; nomes em inglês.',
};

// Repetir a mesma busca não deve gastar a cota do visitante.
const cacheBuscas = new Map();

function estaLogado() {
    return Boolean(window.NLSession && window.NLSession.logado());
}

function cabecalhosAuth() {
    const token = window.NLSession && window.NLSession.token();
    return token ? { Authorization: 'Bearer ' + token } : {};
}

function mostrarSaldo(info) {
    if (!limiteInfo || !window.NLLimite) return;
    limiteInfo.replaceChildren();
    if (info) limiteInfo.appendChild(window.NLLimite.faixa(info));
}

function limparLista() {
    foodList.replaceChildren();
    ordemBar.hidden = true;
}

function esconderResultados() {
    limparLista();
    loadingState.style.display = 'none';
    emptyState.style.display = 'none';
    initialState.style.display = 'none';
}

function mostrarEsgotado(info) {
    cotaEsgotada = true;
    esconderResultados();
    if (limiteInfo && window.NLLimite && info) {
        limiteInfo.replaceChildren(window.NLLimite.cartao(info, 'taco'));
    }
}

// Resultado: { itens } em sucesso, { esgotado: info } quando a cota do dia acabou.
async function buscarAlimentos(termo) {
    const chave = regiao + '|' + termo.toLowerCase();
    if (cacheBuscas.has(chave)) return { itens: cacheBuscas.get(chave) };

    try {
        const q = encodeURIComponent(termo);
        const res = await fetch(`/api/alimentos/consulta?busca=${q}&regiao=${encodeURIComponent(regiao)}`, { headers: cabecalhosAuth() });

        if (res.status === 429) {
            const corpo = await res.json().catch(() => ({}));
            if (corpo && corpo.limite_diario && window.NLLimite) {
                return { esgotado: window.NLLimite.doCorpo(corpo) };
            }
            console.error('Muitas requisições:', corpo && (corpo.mensagem || corpo.message));
            return { itens: [] };
        }

        if (!res.ok) {
            console.error('Resposta inválida da API:', res.status);
            return { itens: [] };
        }

        if (window.NLLimite) mostrarSaldo(window.NLLimite.doCabecalho(res));

        const data = await res.json();
        const itens = Array.isArray(data) ? data : [];
        cacheBuscas.set(chave, itens);
        return { itens };
    } catch (err) {
        console.error('Erro ao buscar alimentos:', err);
        return { itens: [] };
    }
}

// A TACO usa hífen no lugar de espaço ("Carne-bovina-cozido"): na tela fica "Carne bovina cozido".
function nomeLegivel(nome) {
    return String(nome || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

// "2,6" → 2.6. "NA" e "Tr" não são zero: ficam sem número.
function numero(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}

// Valor na porção escolhida (a tabela é por 100 g); texto não numérico passa como veio.
function naPorcao(v, casas = 1) {
    const n = numero(v);
    if (n === null) return v === null || v === undefined || v === '' ? '–' : String(v);
    return (n * Number(porcaoSelect.value) / 100).toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

function criar(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
}

function cartao(item) {
    const li = criar('li', 'alimento');
    const nome = item.fonte && item.fonte !== 'TACO' ? (item.nome_alimento || item.nome || '') : nomeLegivel(item.nome_alimento || item.nome);
    const titulo = criar('h2', '', nome);
    if (item.fonte && item.fonte !== 'TACO') titulo.appendChild(criar('small', 'fonte-tag', item.fonte));
    li.appendChild(titulo);

    const kcal = criar('p', 'alimento-kcal');
    kcal.append(criar('b', '', naPorcao(item.energia_kcal ?? item.kcal, 0)), criar('span', '', 'kcal em ' + porcaoSelect.value + ' g'));
    li.appendChild(kcal);

    // A barra mostra gramas do macro por 100 g do alimento (não muda com a porção).
    const macros = criar('dl', 'alimento-macros');
    [['Proteína', item.proteina ?? item.prot], ['Carboidrato', item.carboidratos ?? item.carb], ['Gordura', item.lipideos ?? item.lip]].forEach(([rotulo, v]) => {
        const caixa = criar('div');
        const barra = criar('i');
        barra.style.setProperty('--w', Math.min(100, numero(v) || 0) + '%');
        caixa.append(criar('dt', '', rotulo), criar('dd', '', naPorcao(v) + ' g'), barra);
        macros.appendChild(caixa);
    });
    li.appendChild(macros);

    const mais = criar('details');
    mais.appendChild(criar('summary', '', 'Fibra e minerais'));
    const lista = criar('dl');
    [['Fibra', item.fibra_alimentar ?? item.fibra, 'g'], ['Cálcio', item.calcio, 'mg'], ['Ferro', item.ferro, 'mg'], ['Sódio', item.sodio, 'mg']].forEach(([rotulo, v, unidade]) => {
        lista.append(criar('dt', '', rotulo), criar('dd', '', naPorcao(v) + ' ' + unidade));
    });
    mais.appendChild(lista);
    li.appendChild(mais);
    return li;
}

function ordenados() {
    const lista = ultimos.slice();
    if (ordem === 'proteina') lista.sort((a, b) => (numero(b.proteina) ?? -1) - (numero(a.proteina) ?? -1));
    if (ordem === 'kcal') lista.sort((a, b) => (numero(a.energia_kcal) ?? Infinity) - (numero(b.energia_kcal) ?? Infinity));
    return lista;
}

function renderCartoes(data) {
    ultimos = Array.isArray(data) ? data : [];
    limparLista();
    initialState.style.display = 'none';
    emptyState.style.display = ultimos.length ? 'none' : 'flex';
    if (!ultimos.length) return;
    ordemBar.hidden = false;
    contagem.textContent = ultimos.length === 1 ? '1 alimento' : ultimos.length + ' alimentos';
    ordenados().forEach((item) => foodList.appendChild(cartao(item)));
}

// Buscas recentes ficam só neste aparelho.
function recentes() {
    try { return JSON.parse(localStorage.getItem('nl-buscas') || '[]'); } catch (_) { return []; }
}

function lembrar(termo) {
    const t = termo.toLowerCase();
    try { localStorage.setItem('nl-buscas', JSON.stringify([t, ...recentes().filter((x) => x !== t)].slice(0, 6))); } catch (_) { /* ok */ }
}

function mostrarRecentes() {
    const caixa = document.getElementById('recentes');
    const lista = recentes();
    caixa.hidden = !lista.length;
    caixa.replaceChildren();
    if (!lista.length) return;
    caixa.appendChild(criar('p', '', 'Você procurou há pouco'));
    lista.forEach((t) => {
        const b = criar('button', 'categoria', String(t));
        b.type = 'button';
        b.addEventListener('click', () => procurar(String(t)));
        caixa.appendChild(b);
    });
}

function procurar(termo) {
    searchInput.value = termo;
    searchInput.dispatchEvent(new Event('input'));
}

function mostrarFonte() {
    const el = document.getElementById('fonteInfo');
    if (el) el.textContent = FONTES_DA_REGIAO[regiao] || '';
}

// Base de alimentos por região (Brasil, EUA, Europa): só aparece quando o servidor tem mais de uma.
(function iniciarRegiao() {
    const campo = document.getElementById('regiaoCampo');
    const sel = document.getElementById('regiaoSelect');
    mostrarFonte();
    if (!campo || !sel) return;
    let salva = null;
    try { salva = localStorage.getItem('nl-regiao'); } catch (_) { /* sem armazenamento */ }
    fetch('/api/alimentos/regioes').then((r) => r.json()).then((d) => {
        const regioes = (d && d.regioes) || [];
        regiao = regioes.some((r) => r.codigo === salva) ? salva : (d.padrao || 'BR');
        mostrarFonte();
        if (regioes.length < 2) return;
        regioes.forEach((r) => sel.appendChild(new Option(`${r.nome} (${r.fonte})`, r.codigo)));
        sel.value = regiao;
        campo.hidden = false;
    }).catch(() => { /* fica no Brasil */ });
    sel.addEventListener('change', () => {
        regiao = sel.value;
        try { localStorage.setItem('nl-regiao', regiao); } catch (_) { /* ok */ }
        mostrarFonte();
        searchInput.dispatchEvent(new Event('input'));
    });
})();

// Saldo inicial: visitante vê quantas consultas ainda tem (ou o aviso, se já acabaram); logado não vê nada.
if (window.NLLimite) {
    window.NLLimite.status('taco').then((info) => {
        if (!info) return;
        if (info.restantes <= 0) mostrarEsgotado(info);
        else mostrarSaldo(info);
    });
}

// Event Listener com Debounce (evita busca a cada letra)
searchInput.addEventListener('input', (e) => {
    const term = e.target.value.trim();

    // Limpar estados anteriores
    clearTimeout(debounceTimer);
    document.querySelectorAll('#categorias .categoria').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.q === term.toLowerCase())));

    // Visitante: busca de 1 letra gasta cota à toa, então pede pelo menos 2.
    const minimo = estaLogado() ? 1 : 2;

    if (term.length < minimo) {
        limparLista();
        loadingState.style.display = 'none';
        emptyState.style.display = 'none';
        mostrarRecentes();
        initialState.style.display = cotaEsgotada ? 'none' : 'flex';
        return;
    }

    // Cota do dia já esgotada e busca ainda não feita: nem tenta (o servidor recusaria).
    if (cotaEsgotada && !cacheBuscas.has(regiao + '|' + term.toLowerCase())) {
        esconderResultados();
        return;
    }

    // Mostrar Loading
    loadingState.style.display = 'flex';
    limparLista();
    emptyState.style.display = 'none';
    initialState.style.display = 'none';

    // Aguarda usuário parar de digitar por 500ms
    debounceTimer = setTimeout(async () => {
        const resultado = await buscarAlimentos(term);
        loadingState.style.display = 'none';
        // A pessoa já mudou o texto enquanto a resposta vinha: descarta.
        if (searchInput.value.trim() !== term) return;

        if (resultado.esgotado) {
            mostrarEsgotado(resultado.esgotado);
            return;
        }
        if (resultado.itens.length) lembrar(term);
        renderCartoes(resultado.itens);
    }, 500);
});

document.getElementById('buscaForm').addEventListener('submit', (e) => { e.preventDefault(); searchInput.blur(); procurar(searchInput.value); });
document.getElementById('categorias').addEventListener('click', (e) => {
    const b = e.target.closest('.categoria');
    if (b) procurar(b.dataset.q);
});
porcaoSelect.addEventListener('change', () => { if (ultimos.length && !ordemBar.hidden) renderCartoes(ultimos); });
ordemBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ordem]');
    if (!b) return;
    ordem = b.dataset.ordem;
    ordemBar.querySelectorAll('[data-ordem]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderCartoes(ultimos);
});

mostrarRecentes();
// Link direto de uma busca (?q=arroz), usado pela barra de comando.
const termoInicial = new URLSearchParams(location.search).get('q');
if (termoInicial) procurar(termoInicial.slice(0, 80));
