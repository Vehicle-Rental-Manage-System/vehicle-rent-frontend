export function renderFooter(container, rootPath) {
  container.innerHTML = `
    <footer class="site-footer">
      <div class="site-footer__main">
        <div class="footer-brand">
          <a class="brand brand--footer" href="${rootPath}index.html">
            <span class="brand__icon" aria-hidden="true"><i class="fa-solid fa-person-biking"></i></span>
            <span class="brand__name">ridewise<span>.</span></span>
          </a>
          <p>Your next ride is closer than you think. Find the right two-wheeler for every journey.</p>
        </div>
        <div class="footer-links">
          <h2>Explore</h2>
          <a href="${rootPath}pages/vehicles.html">All vehicles</a>
          <a href="${rootPath}pages/compare.html">Compare rides</a>
          <a href="${rootPath}pages/booking.html">Make a rental</a>
        </div>
        <div class="footer-links">
          <h2>Your account</h2>
          <a href="${rootPath}pages/login.html">Log in</a>
          <a href="${rootPath}pages/register.html">Create account</a>
          <a href="${rootPath}pages/profile.html">My profile</a>
          <a href="${rootPath}pages/my-bookings.html">My rentals</a>
        </div>
      </div>
      <div class="site-footer__bottom">
        <span>&copy; <span data-current-year></span> Ridewise. All rights reserved.</span>
        <span>Made for the journey.</span>
      </div>
    </footer>
  `;

  const year = container.querySelector("[data-current-year]");
  if (!year) {
    throw new Error("The footer year element is missing.");
  }
  year.textContent = String(new Date().getFullYear());
}