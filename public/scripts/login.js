document.addEventListener('DOMContentLoaded', function() {
    const container = document.querySelector('.container');
    const registerBtn = document.querySelector('.register-btn');
    const loginBtn = document.querySelector('.login-btn');

    // Abas "Entrar" / "Criar conta": o CSS mostra um formulário por vez pela classe .active do container
    if (container && registerBtn && loginBtn) {
        const mostrar = function (cadastro, mudarFoco) {
            container.classList.toggle('active', cadastro);
            [[loginBtn, !cadastro], [registerBtn, cadastro]].forEach(function (par) {
                par[0].setAttribute('aria-selected', par[1] ? 'true' : 'false');
                par[0].tabIndex = par[1] ? 0 : -1;
            });
            if (mudarFoco) (cadastro ? registerBtn : loginBtn).focus();
        };

        // /login#cadastro (vindo do tutorial do Salus) já abre o formulário de cadastro
        if (location.hash === '#cadastro') mostrar(true, false);

        registerBtn.addEventListener('click', (e) => { e.preventDefault(); mostrar(true, false); });
        loginBtn.addEventListener('click', (e) => { e.preventDefault(); mostrar(false, false); });

        // Setas esquerda/direita trocam de aba (padrão de abas para teclado)
        [loginBtn, registerBtn].forEach(function (aba) {
            aba.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    mostrar(aba === loginBtn, true);
                }
            });
        });
    }

    // Mostrar/ocultar a senha: botão de verdade (teclado e leitor de tela), um por campo de senha
    document.querySelectorAll('.ver-senha').forEach(function (botao) {
        const campo = botao.parentElement && botao.parentElement.querySelector('input');
        if (!campo) return;
        botao.addEventListener('click', function () {
            const mostrar = campo.type === 'password';
            campo.type = mostrar ? 'text' : 'password';
            botao.setAttribute('aria-pressed', mostrar ? 'true' : 'false');
            botao.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
            const icone = botao.querySelector('i');
            if (icone) {
                icone.classList.toggle('bx-show', !mostrar);
                icone.classList.toggle('bx-hide', mostrar);
            }
        });
    });
});
