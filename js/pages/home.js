import { demoVehicles } from "../data/vehicles.js";
import {
  VEHICLE_AVAILABILITY_STORAGE_KEY,
  readVehicleStatuses,
} from "../services/vehicle-availability.js";

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function renderFeaturedVehicles(container, rootPath) {
  let statuses;
  try {
    statuses = readVehicleStatuses(demoVehicles);
  } catch (error) {
    container.textContent = `Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`;
    return;
  }
  container.innerHTML = demoVehicles.slice(0, 4).map((vehicle) => {
    const available = statuses.get(vehicle.id) === "Available";
    const detailsUrl = `${rootPath}pages/vehicle-details.html?id=${encodeURIComponent(vehicle.id)}`;
    const bookingUrl = `${rootPath}pages/booking.html?vehicle=${encodeURIComponent(vehicle.id)}`;

    return `
      <article class="ride-card">
        <a class="ride-card__image" href="${detailsUrl}" aria-label="View rental information for ${vehicle.name}">
          <img src="${vehicle.image}" alt="${vehicle.name}, demo ${vehicle.categoryLabel.toLowerCase()}" loading="lazy" data-fallback-image>
          <span class="ride-card__status${available ? "" : " ride-card__status--unavailable"}">${available ? "Available" : "Unavailable"}</span>
        </a>
        <div class="ride-card__body">
          <span class="ride-card__category">${vehicle.categoryLabel}</span>
          <h3 class="ride-card__title">${vehicle.name}</h3>
          <p class="ride-card__model">${vehicle.brand} · ${vehicle.model}</p>
          <p class="ride-card__description">${vehicle.description}</p>
          <div class="ride-card__price-row">
            <span class="ride-card__price">$${vehicle.pricePerDay}<small> / day · $${vehicle.deposit} deposit</small></span>
            <span class="ride-card__demo">Demo listing</span>
          </div>
          <div class="ride-card__actions">
            <a class="button button--outline" href="${detailsUrl}">Rental information</a>
            ${available
              ? `<a class="button" href="${bookingUrl}">Rent now</a>`
              : '<button class="button" type="button" disabled>Unavailable</button>'}
          </div>
        </div>
      </article>
    `;
  }).join("");

}

function attachImageFallbacks(container) {
  const fallbackUrl = new URL("../../images/vehicle-placeholder.svg", import.meta.url).href;

  for (const image of container.querySelectorAll("[data-fallback-image]")) {
    const applyFallback = () => {
      if (image.dataset.fallbackApplied) {
        return;
      }

      image.dataset.fallbackApplied = "true";
      image.src = fallbackUrl;
      image.removeAttribute("data-fallback-image");
    };

    image.addEventListener("error", applyFallback, { once: true });
    if (image.complete && image.naturalWidth === 0) {
      applyFallback();
    }
  }
}

function initializeSearch(form, rootPath) {
  const startDate = form.elements.namedItem("startDate");
  const endDate = form.elements.namedItem("endDate");
  const today = new Date();

  startDate.min = formatDate(today);
  endDate.min = formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));

  startDate.addEventListener("change", () => {
    const pickedUp = new Date(`${startDate.value}T00:00:00`);
    const nextDay = new Date(pickedUp.getFullYear(), pickedUp.getMonth(), pickedUp.getDate() + 1);
    const earliestReturn = formatDate(nextDay);
    endDate.min = earliestReturn;

    if (!endDate.value || endDate.value < earliestReturn) {
      endDate.value = earliestReturn;
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!form.reportValidity()) {
      return;
    }

    if (endDate.value <= startDate.value) {
      endDate.setCustomValidity("Choose a return date after the pickup date.");
      endDate.reportValidity();
      endDate.setCustomValidity("");
      return;
    }

    const formData = new FormData(form);
    const search = new URLSearchParams();
    const category = formData.get("category");

    if (category) {
      search.set("category", String(category));
    }
    search.set("startDate", String(formData.get("startDate")));
    search.set("endDate", String(formData.get("endDate")));

    window.location.href = `${rootPath}pages/vehicles.html?${search.toString()}`;
  });
}

export function initializeHomePage(rootPath) {
  const featuredContainer = document.querySelector("[data-featured-vehicles]");
  const searchForm = document.querySelector("[data-home-search]");
  const homePage = document.querySelector("[data-home-page]");

  if (!featuredContainer || !(searchForm instanceof HTMLFormElement) || !homePage) {
    throw new Error("The home page is missing required content.");
  }

  renderFeaturedVehicles(featuredContainer, rootPath);
  window.addEventListener("storage", (event) => {
    if (event.key === VEHICLE_AVAILABILITY_STORAGE_KEY) {
      renderFeaturedVehicles(featuredContainer, rootPath);
      attachImageFallbacks(homePage);
    }
  });
  attachImageFallbacks(homePage);
  initializeSearch(searchForm, rootPath);
}
