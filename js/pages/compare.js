import { demoVehicles } from "../data/vehicles.js";
import {
  COMPARE_STORAGE_KEY,
  getComparedVehicles,
  removeVehicleFromCompare,
} from "../services/compare.js";
import {
  VEHICLE_AVAILABILITY_STORAGE_KEY,
  readVehicleStatuses,
} from "../services/vehicle-availability.js";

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

function renderVehicleCard(vehicle, rootPath) {
  const available = vehicle.availability === "available";
  const bookingUrl = `${rootPath}pages/booking.html?vehicle=${encodeURIComponent(vehicle.id)}`;

  return `
    <article class="compare-card">
      <div class="compare-card__image">
        <img src="${escapeHTML(vehicle.image)}" alt="${escapeHTML(vehicle.name)}, ${escapeHTML(vehicle.categoryLabel.toLowerCase())}" loading="lazy" data-fallback-image>
        <span class="ride-card__status${available ? "" : " ride-card__status--unavailable"}">${available ? "Available" : "Unavailable"}</span>
      </div>
      <div class="compare-card__body">
        <span class="ride-card__category">${escapeHTML(vehicle.categoryLabel)}</span>
        <h3>${escapeHTML(vehicle.name)}</h3>
        <p class="compare-card__model">${escapeHTML(vehicle.brand)} · ${escapeHTML(vehicle.model)}</p>
        <div class="compare-card__prices">
          <span><small>Rental / day</small><strong>${formatPrice(vehicle.pricePerDay)}</strong></span>
          <span><small>Security deposit</small><strong>${formatPrice(vehicle.deposit)}</strong></span>
        </div>
        <div class="compare-card__actions">
          ${available
            ? `<a class="button" href="${bookingUrl}">Rent Now</a>`
            : '<button class="button" type="button" disabled aria-disabled="true">Unavailable</button>'}
          <button class="button button--outline" type="button" data-remove-compare="${escapeHTML(vehicle.id)}" aria-label="Remove ${escapeHTML(vehicle.name)} from comparison">Remove Vehicle</button>
        </div>
      </div>
    </article>
  `;
}

function renderComparisonTable(vehicles) {
  const rows = [
    ["Name", (vehicle) => escapeHTML(vehicle.name)],
    ["Brand", (vehicle) => escapeHTML(vehicle.brand)],
    ["Model", (vehicle) => escapeHTML(vehicle.model)],
    ["Category", (vehicle) => escapeHTML(vehicle.categoryLabel)],
    ["Rental price / day", (vehicle) => formatPrice(vehicle.pricePerDay)],
    ["Security deposit", (vehicle) => formatPrice(vehicle.deposit)],
    ["Availability", (vehicle) => `<span class="compare-table__availability${vehicle.availability === "available" ? "" : " is-unavailable"}">${vehicle.availability === "available" ? "Available" : "Unavailable"}</span>`],
    ["Description", (vehicle) => escapeHTML(vehicle.description)],
  ];

  return {
    head: `<tr><th scope="col">Specification</th>${vehicles.map((vehicle) => `<th scope="col">${escapeHTML(vehicle.name)}</th>`).join("")}</tr>`,
    body: rows.map(([label, valueForVehicle]) => (
      `<tr><th scope="row">${label}</th>${vehicles.map((vehicle) => `<td>${valueForVehicle(vehicle)}</td>`).join("")}</tr>`
    )).join(""),
  };
}

export function initializeComparePage(rootPath) {
  const root = document.querySelector("[data-compare-page]");
  const emptyState = root?.querySelector("[data-compare-empty]");
  const results = root?.querySelector("[data-compare-results]");
  const alert = root?.querySelector("[data-compare-alert]");
  const feedback = root?.querySelector("[data-compare-feedback]");
  const cards = root?.querySelector("[data-compare-cards]");
  const tableHead = root?.querySelector("[data-compare-table-head]");
  const tableBody = root?.querySelector("[data-compare-table-body]");

  if (!root || !emptyState || !results || !alert || !feedback || !cards || !tableHead || !tableBody) {
    throw new Error("The compare page is missing required content.");
  }

  function showAlert(message) {
    alert.textContent = message;
    alert.hidden = false;
  }

  function render() {
    alert.hidden = true;
    let vehicles;
    try {
      const statuses = readVehicleStatuses(demoVehicles);
      vehicles = getComparedVehicles(demoVehicles).map((vehicle) => ({
        ...vehicle,
        availability: statuses.get(vehicle.id) === "Available" ? "available" : "unavailable",
      }));
    } catch (error) {
      emptyState.hidden = false;
      results.hidden = true;
      showAlert(error.message);
      return;
    }

    const groups = new Set(vehicles.map((vehicle) => (
      vehicle.category === "motorcycle" || vehicle.category === "electric-motorcycle"
        ? "motorcycle"
        : "bicycle"
    )));
    if (groups.size > 1) {
      const firstGroup = vehicles[0].category === "motorcycle" || vehicles[0].category === "electric-motorcycle"
        ? "motorcycle"
        : "bicycle";
      vehicles = vehicles.filter((vehicle) => (
        vehicle.category === "motorcycle" || vehicle.category === "electric-motorcycle"
          ? "motorcycle"
          : "bicycle"
      ) === firstGroup);
      showAlert("Your saved list contains both motorcycles and bicycles. Only the first vehicle's category is shown; remove those rides before comparing the other category.");
    }

    if (vehicles.length === 0) {
      emptyState.hidden = false;
      results.hidden = true;
      return;
    }

    emptyState.hidden = true;
    results.hidden = false;
    cards.innerHTML = vehicles.map((vehicle) => renderVehicleCard(vehicle, rootPath)).join("");
    const table = renderComparisonTable(vehicles);
    tableHead.innerHTML = table.head;
    tableBody.innerHTML = table.body;
    addImageFallbacks(cards);
  }

  cards.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-remove-compare]") : null;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    const vehicle = demoVehicles.find((item) => item.id === target.dataset.removeCompare);
    try {
      removeVehicleFromCompare(target.dataset.removeCompare, demoVehicles);
      feedback.textContent = vehicle ? `${vehicle.name} was removed from your comparison.` : "Vehicle removed from your comparison.";
      feedback.hidden = false;
      render();
    } catch (error) {
      showAlert(error.message);
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === COMPARE_STORAGE_KEY || event.key === VEHICLE_AVAILABILITY_STORAGE_KEY || event.key === null) {
      render();
    }
  });

  render();
}