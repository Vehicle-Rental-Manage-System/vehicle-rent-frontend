import { demoVehicles } from "../data/vehicles.js";
import { addVehicleToCompare, readComparedVehicleIds } from "../services/compare.js";
import {
  VEHICLE_AVAILABILITY_STORAGE_KEY,
  readVehicleStatuses,
} from "../services/vehicle-availability.js";

const CATEGORY_LABELS = {
  motorcycle: "Motorcycles",
  "electric-motorcycle": "Electric motorcycles",
  bicycle: "Bicycles",
  "electric-bicycle": "Electric bicycles",
};

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatPrice(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function addImageFallbacks(container) {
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

function buildBookingUrl(rootPath, vehicle) {
  const search = new URLSearchParams({ vehicle: vehicle.id });
  const currentSearch = new URLSearchParams(window.location.search);
  for (const name of ["startDate", "endDate"]) {
    const value = currentSearch.get(name);
    if (value) {
      search.set(name, value);
    }
  }
  return `${rootPath}pages/booking.html?${search.toString()}`;
}

function renderVehicleCard(vehicle, rootPath, comparedVehicleIds) {
  const available = vehicle.availability === "available";
  const isCompared = comparedVehicleIds.includes(vehicle.id);
  const name = escapeHTML(vehicle.name);
  const detailsUrl = `${rootPath}pages/vehicle-details.html?id=${encodeURIComponent(vehicle.id)}`;
  const bookingUrl = buildBookingUrl(rootPath, vehicle);

  return `
    <article class="ride-card vehicles-card">
      <a class="ride-card__image" href="${detailsUrl}" aria-label="View rental information for ${name}">
        <img src="${escapeHTML(vehicle.image)}" alt="${name}, ${escapeHTML(vehicle.categoryLabel.toLowerCase())}" loading="lazy" data-fallback-image>
        <span class="ride-card__status${available ? "" : " ride-card__status--unavailable"}">${available ? "Available" : "Unavailable"}</span>
      </a>
      <div class="ride-card__body">
        <span class="ride-card__category">${escapeHTML(vehicle.categoryLabel)}</span>
        <h3 class="ride-card__title">${name}</h3>
        <p class="ride-card__model">${escapeHTML(vehicle.brand)} · ${escapeHTML(vehicle.model)}</p>
        <p class="ride-card__description">${escapeHTML(vehicle.description)}</p>
        <dl class="vehicles-card__pricing">
          <div><dt>Rental price</dt><dd>${formatPrice(vehicle.pricePerDay)} <span>/ day</span></dd></div>
          <div><dt>Security deposit</dt><dd>${formatPrice(vehicle.deposit)}</dd></div>
        </dl>
        <div class="ride-card__actions">
          <a class="button button--outline" href="${detailsUrl}">Rental information</a>
          ${available
            ? `<a class="button" href="${bookingUrl}">Rent now</a>`
            : '<button class="button" type="button" disabled aria-disabled="true">Unavailable</button>'}
          <button class="button button--outline vehicles-card__compare" type="button" data-compare-vehicle="${escapeHTML(vehicle.id)}" aria-pressed="${isCompared}"${isCompared ? " disabled" : ""}>${isCompared ? "Added to Compare" : "Add to Compare"}</button>
        </div>
      </div>
    </article>
  `;
}

export function initializeVehiclesPage(rootPath) {
  const root = document.querySelector("[data-vehicles-page]");
  const form = root?.querySelector("[data-vehicle-filters]");
  const grid = root?.querySelector("[data-vehicle-grid]");
  const count = root?.querySelector("[data-vehicle-count]");
  const state = root?.querySelector("[data-vehicle-state]");
  const compareFeedback = root?.querySelector("[data-vehicle-compare-feedback]");

  if (!(form instanceof HTMLFormElement) || !grid || !count || !state || !compareFeedback) {
    throw new Error("The vehicle listing page is missing required content.");
  }

  const searchInput = form.querySelector("[data-vehicle-search]");
  const categoryFilter = form.querySelector("[data-category-filter]");
  const availabilityFilter = form.querySelector("[data-availability-filter]");
  const minPriceInput = form.querySelector("[data-min-price]");
  const maxPriceInput = form.querySelector("[data-max-price]");
  const sortFilter = form.querySelector("[data-sort-filter]");
  const params = new URLSearchParams(window.location.search);

  const initialCategory = params.get("category");
  if (initialCategory && Object.hasOwn(CATEGORY_LABELS, initialCategory)) {
    categoryFilter.value = initialCategory;
  }
  searchInput.value = params.get("q") || "";

  function render() {
    state.hidden = true;
    state.textContent = "";
    let statuses;
    try {
      statuses = readVehicleStatuses(demoVehicles);
    } catch (error) {
      grid.replaceChildren();
      count.textContent = "Availability could not be checked";
      state.textContent = `Vehicle availability could not be loaded. ${error instanceof Error ? error.message : String(error)}`;
      state.hidden = false;
      return;
    }
    let comparedVehicleIds = [];
    try {
      comparedVehicleIds = readComparedVehicleIds();
    } catch (error) {
      compareFeedback.textContent = error.message;
      compareFeedback.hidden = false;
    }
    const minPrice = minPriceInput.value === "" ? null : Number(minPriceInput.value);
    const maxPrice = maxPriceInput.value === "" ? null : Number(maxPriceInput.value);

    if ((minPrice !== null && minPrice < 0) || (maxPrice !== null && maxPrice < 0)) {
      grid.replaceChildren();
      count.textContent = "Check your price range";
      state.textContent = "Prices must be zero or greater.";
      state.hidden = false;
      return;
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      grid.replaceChildren();
      count.textContent = "Check your price range";
      state.textContent = "The minimum price must not exceed the maximum price.";
      state.hidden = false;
      return;
    }

    const query = searchInput.value.trim().toLocaleLowerCase();
    const selectedCategory = categoryFilter.value;
    const selectedAvailability = availabilityFilter.value;
    const vehicles = demoVehicles.filter((vehicle) => {
      const searchable = `${vehicle.name} ${vehicle.brand} ${vehicle.model} ${vehicle.description}`.toLocaleLowerCase();
      return (!query || searchable.includes(query))
        && (!selectedCategory || vehicle.category === selectedCategory)
        && (!selectedAvailability || (statuses.get(vehicle.id) === "Available" ? "available" : "unavailable") === selectedAvailability)
        && (minPrice === null || vehicle.pricePerDay >= minPrice)
        && (maxPrice === null || vehicle.pricePerDay <= maxPrice);
    });

    switch (sortFilter.value) {
      case "price-low-high":
        vehicles.sort((first, second) => first.pricePerDay - second.pricePerDay);
        break;
      case "price-high-low":
        vehicles.sort((first, second) => second.pricePerDay - first.pricePerDay);
        break;
      case "name":
        vehicles.sort((first, second) => first.name.localeCompare(second.name));
        break;
    }

    count.textContent = `${vehicles.length} ${vehicles.length === 1 ? "vehicle" : "vehicles"} found`;
    if (vehicles.length === 0) {
      grid.replaceChildren();
      state.textContent = "No vehicles match those filters. Try adjusting your search.";
      state.hidden = false;
      return;
    }

    grid.innerHTML = vehicles.map((vehicle) => renderVehicleCard({
      ...vehicle,
      availability: statuses.get(vehicle.id) === "Available" ? "available" : "unavailable",
    }, rootPath, comparedVehicleIds)).join("");
    addImageFallbacks(grid);
  }

  grid.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-compare-vehicle]") : null;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    const vehicle = demoVehicles.find((item) => item.id === target.dataset.compareVehicle);
    if (!vehicle) {
      throw new Error("The selected vehicle is not in the current inventory.");
    }

    try {
      const result = addVehicleToCompare(vehicle, demoVehicles);
      if (result === "added") {
        compareFeedback.textContent = `${vehicle.name} added to your comparison.`;
      } else if (result === "already-added") {
        compareFeedback.textContent = `${vehicle.name} is already in your comparison.`;
      } else {
        compareFeedback.textContent = "Compare motorcycles with electric motorcycles, or bicycles with electric bicycles. These groups cannot be mixed.";
      }
      compareFeedback.hidden = false;
      render();
    } catch (error) {
      compareFeedback.textContent = error.message;
      compareFeedback.hidden = false;
    }
  });

  form.addEventListener("input", render);
  form.addEventListener("change", render);
  form.addEventListener("reset", () => {
    window.requestAnimationFrame(render);
  });
  window.addEventListener("storage", (event) => {
    if (event.key === VEHICLE_AVAILABILITY_STORAGE_KEY) {
      render();
    }
  });
  render();
}

function renderVehicleDetails(vehicle, rootPath, available) {
  const bookingUrl = buildBookingUrl(rootPath, vehicle);

  return `
    <article class="vehicle-detail">
      <div class="vehicle-detail__media">
        <img src="${escapeHTML(vehicle.image)}" alt="${escapeHTML(vehicle.name)}, ${escapeHTML(vehicle.categoryLabel.toLowerCase())}" data-fallback-image>
        <span class="ride-card__status${available ? "" : " ride-card__status--unavailable"}">${available ? "Available" : "Unavailable"}</span>
      </div>
      <div class="vehicle-detail__content">
        <span class="ride-card__category">${escapeHTML(vehicle.categoryLabel)}</span>
        <h1>${escapeHTML(vehicle.name)}</h1>
        <p class="vehicle-detail__model">${escapeHTML(vehicle.brand)} · ${escapeHTML(vehicle.model)}</p>
        <p class="vehicle-detail__description">${escapeHTML(vehicle.description)}</p>
        <div class="vehicle-detail__facts">
          <div><span>Category</span><strong>${escapeHTML(vehicle.categoryLabel)}</strong></div>
          <div><span>Brand</span><strong>${escapeHTML(vehicle.brand)}</strong></div>
          <div><span>Model</span><strong>${escapeHTML(vehicle.model)}</strong></div>
          <div><span>Availability</span><strong>${available ? "Available" : "Unavailable"}</strong></div>
        </div>
        <section class="vehicle-detail__estimate" aria-labelledby="estimate-title">
          <h2 id="estimate-title">Rental estimate</h2>
          <label for="rental-days">Rental days</label>
          <input id="rental-days" type="number" min="1" max="30" value="1" inputmode="numeric" data-rental-days>
          <dl>
            <div><dt>Daily rental</dt><dd>${formatPrice(vehicle.pricePerDay)}</dd></div>
            <div><dt>Rental subtotal</dt><dd data-rental-subtotal>${formatPrice(vehicle.pricePerDay)}</dd></div>
            <div><dt>Security deposit</dt><dd>${formatPrice(vehicle.deposit)}</dd></div>
            <div class="vehicle-detail__total"><dt>Estimated total</dt><dd data-rental-total>${formatPrice(vehicle.pricePerDay + vehicle.deposit)}</dd></div>
          </dl>
          <p>Sample estimate only. Additional charges and rental terms are not configured.</p>
          ${available
            ? `<a class="button" href="${bookingUrl}"><i class="fa-solid fa-calendar-check" aria-hidden="true"></i> Rent this vehicle</a>`
            : '<button class="button" type="button" disabled aria-disabled="true">Currently unavailable</button>'}
        </section>
      </div>
      <section class="vehicle-detail__policy">
        <h2>Rental information</h2>
        <p>Pickup instructions, required documents, return rules, damage policies, and deposit conditions must be confirmed with the rental operator. They are not provided by the current sample inventory.</p>
      </section>
    </article>
  `;
}

export function initializeVehicleDetailsPage(rootPath) {
  const root = document.querySelector("[data-vehicle-details-page]");
  const container = root?.querySelector("[data-vehicle-details]");
  const state = root?.querySelector("[data-vehicle-details-state]");

  if (!container || !state) {
    throw new Error("The vehicle details page is missing required content.");
  }

  const vehicleId = new URLSearchParams(window.location.search).get("id");
  const vehicle = demoVehicles.find((item) => item.id === vehicleId);
  if (!vehicle) {
    state.textContent = vehicleId
      ? "We couldn't find that vehicle in the current sample inventory. Browse all vehicles to choose another ride."
      : "Select a vehicle from the listing to view its details.";
    state.hidden = false;
    return;
  }

  document.title = `${vehicle.name} | Vehicle Details`;
  function renderDetails() {
    let available = false;
    try {
      available = readVehicleStatuses([vehicle]).get(vehicle.id) === "Available";
      state.hidden = true;
      state.textContent = "";
    } catch (error) {
      state.textContent = `Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`;
      state.hidden = false;
    }
    container.innerHTML = renderVehicleDetails(vehicle, rootPath, available);
    addImageFallbacks(container);

    const daysInput = container.querySelector("[data-rental-days]");
    const subtotalOutput = container.querySelector("[data-rental-subtotal]");
    const totalOutput = container.querySelector("[data-rental-total]");
    const updateEstimate = () => {
      const days = Number(daysInput.value);
      const isValid = Number.isInteger(days) && days >= 1 && days <= 30;
      daysInput.setCustomValidity(isValid ? "" : "Enter between 1 and 30 rental days.");
      if (!isValid) {
        return;
      }
      subtotalOutput.textContent = formatPrice(vehicle.pricePerDay * days);
      totalOutput.textContent = formatPrice(vehicle.pricePerDay * days + vehicle.deposit);
    };
    daysInput.addEventListener("input", updateEstimate);
  }

  renderDetails();
  window.addEventListener("storage", (event) => {
    if (event.key === VEHICLE_AVAILABILITY_STORAGE_KEY) {
      renderDetails();
    }
  });
}