// Script para página TACO - busca em backend
// Comportamento: debounce 500ms, indicador de loading, mensagem quando vazio, renderiza tabela.
// Visitante (sem login): cota diária de consultas (o servidor conta e informa o saldo).
// Logado: consultas ilimitadas.

const searchInput = document.getElementById('searchInput');
const tableBody = document.getElementById('tableBody');
const loadingState = document.getElementById('loadingState');
const emptyState = document.getElementById('emptyState');
const initialState = document.getElementById('initialState');
const foodTable = document.getElementById('foodTable');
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

function esconderResultados() {
    tableBody.innerHTML = '';
    foodTable.style.display = 'none';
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

function renderTable(data) {
    tableBody.innerHTML = '';

    if (!Array.isArray(data) || data.length === 0) {
        foodTable.style.display = 'none';
        emptyState.style.display = 'flex';
        initialState.style.display = 'none';
        return;
    }

    foodTable.style.display = 'table';
    emptyState.style.display = 'none';
    initialState.style.display = 'none';

    // Rótulos usados como "data-label" no card empilhado do celular (ver taco.css).
    const ROTULOS = ['', 'Kcal', 'Prot (g)', 'Lip (g)', 'Carb (g)', 'Fibra (g)', 'Cálcio (mg)', 'Ferro (mg)', 'Sódio (mg)'];

    data.forEach((item) => {
        const row = document.createElement('tr');
        const values = [
            item.fonte && item.fonte !== 'TACO' ? (item.nome_alimento || item.nome || '') : nomeLegivel(item.nome_alimento || item.nome),
            item.energia_kcal ?? item.kcal ?? '',
            item.proteina ?? item.prot ?? '',
            item.lipideos ?? item.lip ?? '',
            item.carboidratos ?? item.carb ?? '',
            item.fibra_alimentar ?? item.fibra ?? '',
            item.calcio ?? '',
            item.ferro ?? '',
            item.sodio ?? '',
        ];
        values.forEach((v, i) => {
            const td = document.createElement('td');
            td.textContent = v === null || v === undefined ? '' : String(v);
            if (i === 0 && item.fonte && item.fonte !== 'TACO') {
                const origem = document.createElement('small');
                origem.className = 'fonte-tag';
                origem.textContent = item.fonte;
                td.appendChild(origem);
            }
            if (ROTULOS[i]) td.setAttribute('data-label', ROTULOS[i]);
            row.appendChild(td);
        });
        tableBody.appendChild(row);
    });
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

    // Visitante: busca de 1 letra gasta cota à toa, então pede pelo menos 2.
    const minimo = estaLogado() ? 1 : 2;

    if (term.length < minimo) {
        tableBody.innerHTML = '';
        foodTable.style.display = 'none';
        loadingState.style.display = 'none';
        emptyState.style.display = 'none';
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
    foodTable.style.display = 'none';
    emptyState.style.display = 'none';
    initialState.style.display = 'none';

    // Aguarda usuário parar de digitar por 500ms
    debounceTimer = setTimeout(async () => {
        const resultado = await buscarAlimentos(term);
        loadingState.style.display = 'none';

        if (resultado.esgotado) {
            mostrarEsgotado(resultado.esgotado);
            return;
        }
        renderTable(resultado.itens);
    }, 500);
});
