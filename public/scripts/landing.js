document.addEventListener('DOMContentLoaded', function () {
  // Suavizar rolagem para âncoras
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      if (this.getAttribute('id') === 'showLogin' || this.getAttribute('id') === 'showCadastro') return;

      e.preventDefault();
      const alvo = document.querySelector(this.getAttribute('href'));
      if (alvo) {
        alvo.scrollIntoView({
          behavior: 'smooth'
        });
      }
    });
  });

  //3 tracinhos no menu responsivo
  const btn = document.getElementById('menu-toggle');
  const nav = document.getElementById('menu-principal') || document.querySelector('nav ul');
  if (btn && nav) {
    // Abre/fecha o menu e avisa o leitor de tela do estado (aria-expanded)
    const definir = function (aberto) {
      nav.classList.toggle('active', aberto);
      btn.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      btn.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
    };

    // Fecha o menu ao tocar em um link ou fora dele, e com Esc (devolvendo o foco ao botão)
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) definir(false); });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target) && !btn.contains(e.target)) definir(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('active')) { definir(false); btn.focus(); }
    });
    btn.addEventListener('click', function () {
      definir(!nav.classList.contains('active'));
    });
  }

  // Componente de busca só é ativado se existir na página
  const searchToggle = document.getElementById('search-toggle');
  const searchBar = document.querySelector('.search-bar');
  const searchInput = searchBar && searchBar.querySelector('input[type="text"]');

  if (searchToggle && searchBar && searchInput) {
    searchToggle.addEventListener('click', function (e) {
      e.preventDefault();
      searchBar.classList.toggle('active');
      if (searchBar.classList.contains('active')) {
        searchInput.focus();
      }
    });
  }
});
