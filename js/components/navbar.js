export function createNavbar(rootPath) {
  return `
    <div class="site-nav-wrap">
      <button
        class="menu-toggle"
        type="button"
        aria-label="Open navigation menu"
        aria-expanded="false"
        aria-controls="primary-navigation"
        data-menu-toggle
      >
        <span></span>
        <span></span>
        <span></span>
      </button>
      <nav class="site-nav" id="primary-navigation" aria-label="Main navigation" data-site-nav>
        <a href="${rootPath}index.html">Home</a>
        <a href="${rootPath}pages/vehicles.html">Explore vehicles</a>
        <a href="${rootPath}pages/compare.html">Compare</a>
        <a href="${rootPath}pages/my-bookings.html">My rentals</a>
      </nav>
    </div>
  `;
}

export function initializeNavbar(header) {
  const toggle = header.querySelector("[data-menu-toggle]");
  const navigation = header.querySelector("[data-site-nav]");

  if (!(toggle instanceof HTMLButtonElement) || !(navigation instanceof HTMLElement)) {
    throw new Error("The shared navigation elements are missing.");
  }

  const closeMenu = () => {
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");
    navigation.classList.remove("is-open");
  };

  toggle.addEventListener("click", () => {
    const isExpanded = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!isExpanded));
    toggle.setAttribute("aria-label", isExpanded ? "Open navigation menu" : "Close navigation menu");
    navigation.classList.toggle("is-open", !isExpanded);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) {
      closeMenu();
    }
  });

  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  for (const link of navigation.querySelectorAll("a")) {
    if (link.pathname.endsWith(currentPage)) {
      link.setAttribute("aria-current", "page");
    }
  }
}