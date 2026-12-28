import { createNavbar, initializeNavbar } from "./navbar.js";

export function renderHeader(container, rootPath) {
  container.innerHTML = `
    <header class="site-header">
      <div class="site-header__inner">
        <a class="brand" href="${rootPath}index.html" aria-label="Ridewise home">
          <span class="brand__icon" aria-hidden="true"><i class="fa-solid fa-person-biking"></i></span>
          <span class="brand__name">ridewise<span>.</span></span>
        </a>
        ${createNavbar(rootPath)}
        <div class="site-header__actions">
          <a class="header-login" href="${rootPath}pages/login.html">Log in</a>
          <a class="button button--small" href="${rootPath}pages/register.html">Get started</a>
        </div>
      </div>
    </header>
  `;

  initializeNavbar(container);
}