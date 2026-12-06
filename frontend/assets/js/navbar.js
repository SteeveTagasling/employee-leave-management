async function loadNavbar() {
  const navbarContainer = document.getElementById('site-navbar');

  if (!navbarContainer) {
    return;
  }

  try {
    const response = await fetch('./partials/navbar.html');

    if (!response.ok) {
      throw new Error('Could not load the navigation bar.');
    }

    navbarContainer.innerHTML = await response.text();
    setActiveNavigationItem();
    bindProfileMenu();
    bindLogoutButton();
  } catch (error) {
    showPageError(error.message);
  }
}

function setActiveNavigationItem() {
  const pageName = window.location.pathname.split('/').pop().replace('.html', '');
  const activePage = pageName === 'dashboard' ? 'dashboard' : pageName;
  const activeLink = document.querySelector(`[data-page="${activePage}"]`);

  activeLink?.setAttribute('aria-current', 'page');
}

function bindProfileMenu() {
  const toggleButton = document.getElementById('profile-menu-toggle');
  const menu = document.getElementById('profile-menu');

  if (!toggleButton || !menu) {
    return;
  }

  function closeMenu() {
    menu.classList.add('hidden');
    toggleButton.setAttribute('aria-expanded', 'false');
  }

  toggleButton.addEventListener('click', event => {
    event.stopPropagation();

    const isOpening = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !isOpening);
    toggleButton.setAttribute('aria-expanded', String(isOpening));
  });

  document.addEventListener('click', event => {
    if (!menu.contains(event.target) && !toggleButton.contains(event.target)) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeMenu();
      toggleButton.focus();
    }
  });
}

function bindLogoutButton() {
  const logoutButton = document.querySelector('[data-logout]');

  logoutButton?.addEventListener('click', async () => {
    try {
      await api('/logout', { method: 'POST' });
    } catch {
      // Clear local credentials even if the API cannot be reached.
    }

    session.clear();
    location.replace('./login.html');
  });
}

loadNavbar();
