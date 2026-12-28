import { renderFooter } from "./components/footer.js";
import { renderHeader } from "./components/header.js";
import { initializeHomePage } from "./pages/home.js";
import { initializeComparePage } from "./pages/compare.js";
import { initializeMyBookingsPage } from "./pages/my-bookings.js";
import { initializeLoginPage } from "./pages/login.js";
import { initializeRegistrationPage } from "./pages/register.js";
import { initializeManagerDashboard } from "./pages/manager.js";
import { initializeStaffDashboard } from "./pages/staff.js";
import { initializeVehicleDetailsPage, initializeVehiclesPage } from "./pages/vehicles.js";
import { initializeBookingPage } from "./pages/booking.js";

const rootPath = document.documentElement.dataset.siteRoot;
const standaloneLayout = document.querySelector("[data-standalone-layout]");

if (!rootPath) {
  throw new Error("The page is missing its shared layout configuration.");
}


if (!standaloneLayout) {
  const headerContainer = document.querySelector("[data-site-header]");
  const footerContainer = document.querySelector("[data-site-footer]");

  if (!headerContainer || !footerContainer) {
    throw new Error("The page is missing its shared header or footer.");
  }

  renderHeader(headerContainer, rootPath);
  renderFooter(footerContainer, rootPath);
}

if (document.querySelector("[data-home-page]")) {
  initializeHomePage(rootPath);
}

if (document.querySelector("[data-vehicles-page]")) {
  initializeVehiclesPage(rootPath);
}

if (document.querySelector("[data-vehicle-details-page]")) {
  initializeVehicleDetailsPage(rootPath);
}

if (document.querySelector("[data-booking-page]")) {
  initializeBookingPage(rootPath);
}

if (document.querySelector("[data-compare-page]")) {
  initializeComparePage(rootPath);
}

if (document.querySelector("[data-my-bookings-page]")) {
  initializeMyBookingsPage();
}

if (document.querySelector("[data-login-page]")) {
  initializeLoginPage(rootPath);
}

if (document.querySelector("[data-register-page]")) {
  initializeRegistrationPage();
}

if (document.querySelector("[data-staff-dashboard]")) {
  initializeStaffDashboard(rootPath);
}

if (document.querySelector("[data-manager-dashboard]")) {
  initializeManagerDashboard();
}