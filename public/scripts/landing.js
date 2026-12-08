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
  const nav = document.querySelector('nav ul');
  if (btn && nav) {
    // Fecha o menu ao tocar em um link ou fora dele
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) nav.classList.remove('active'); });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target) && !btn.contains(e.target)) nav.classList.remove('active'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') nav.classList.remove('active'); });
    btn.addEventListener('click', function () {
      nav.classList.toggle('active');
    });

    // Fecha o menu após clicar em um link (sem impedir o redirecionamento)
    nav.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        setTimeout(() => {
          nav.classList.remove('active');
        }, 200);
      });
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
