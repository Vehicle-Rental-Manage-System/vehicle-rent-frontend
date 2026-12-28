import { demoVehicles } from "../data/vehicles.js";
import {
  VEHICLE_AVAILABILITY_STORAGE_KEY,
  readVehicleStatuses,
} from "../services/vehicle-availability.js";

const MAX_RENTAL_DAYS = 30;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function shiftDate(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getRentalDays(startDate, endDate) {
  return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000);
}

function getInitialDate(value, minimum) {
  return isValidDate(value) && value >= minimum ? value : minimum;
}

function renderBookingForm(vehicle, startDate, endDate) {
  const image = escapeHTML(vehicle.image);
  const name = escapeHTML(vehicle.name);
  return `
    <div class="booking-layout">
      <article class="booking-vehicle-card">
        <div class="booking-vehicle-card__image">
          <img src="${image}" alt="${name}" data-booking-image>
          <span class="ride-card__status" data-booking-availability>Available</span>
        </div>
        <div class="booking-vehicle-card__body">
          <span class="ride-card__category">${escapeHTML(vehicle.categoryLabel)}</span>
          <h2>${name}</h2>
          <p>${escapeHTML(vehicle.brand)} · ${escapeHTML(vehicle.model)}</p>
          <p class="booking-vehicle-card__description">${escapeHTML(vehicle.description)}</p>
          <div class="booking-vehicle-card__facts">
            <span><small>Rental rate</small><strong>${formatCurrency(vehicle.pricePerDay)} / day</strong></span>
            <span><small>Refundable security deposit</small><strong>${formatCurrency(vehicle.deposit)}</strong></span>
          </div>
        </div>
      </article>

      <div class="booking-form-column">
        <form class="booking-form-card" data-booking-form>
          <div class="booking-form-card__heading">
            <span class="eyebrow">YOUR RESERVATION</span>
            <h2>Rental details</h2>
            <p>Enter your contact details and choose your pickup and return dates.</p>
          </div>
          <div class="booking-form-grid">
            <label>Full name<input name="name" autocomplete="name" maxlength="100" required></label>
            <label>Email address<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
            <label class="booking-form-field--full">Phone number<input name="phone" type="tel" autocomplete="tel" maxlength="30" required></label>
            <label>Pickup date<input name="startDate" type="date" min="${dateKey(new Date())}" value="${escapeHTML(startDate)}" required data-booking-start></label>
            <label>Return date<input name="endDate" type="date" min="${escapeHTML(shiftDate(startDate, 1))}" value="${escapeHTML(endDate)}" required data-booking-end></label>
          </div>
          <p class="booking-date-error" data-booking-date-error role="alert" hidden></p>
          <div class="booking-estimate" aria-live="polite">
            <h3>Estimated cost</h3>
            <dl>
              <div><dt>Rental duration</dt><dd data-booking-duration>—</dd></div>
              <div><dt>Rental subtotal</dt><dd data-booking-subtotal>—</dd></div>
              <div><dt>Refundable security deposit</dt><dd>${formatCurrency(vehicle.deposit)}</dd></div>
              <div class="booking-estimate__total"><dt>Estimated amount due</dt><dd data-booking-total>—</dd></div>
            </dl>
            <p>The estimate excludes any charges not listed here. The security deposit is shown separately and is not a payment.</p>
          </div>
          <div class="booking-demo-notice"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>Demo rental only. This site is not connected to a rental service, does not save your contact details, and will not collect payment.</span></div>
          <button class="button booking-submit" type="submit"><i class="fa-solid fa-calendar-check" aria-hidden="true"></i> Confirm demo rental</button>
        </form>
      </div>
    </div>
  `;
}

function renderConfirmation(container, vehicle, data, days, rootPath) {
  const amount = vehicle.pricePerDay * days + vehicle.deposit;
  container.innerHTML = `
    <section class="booking-confirmation" aria-labelledby="booking-confirmation-title">
      <span class="booking-confirmation__icon"><i class="fa-solid fa-circle-check" aria-hidden="true"></i></span>
      <span class="eyebrow">DEMO RENTAL DETAILS</span>
      <h2 id="booking-confirmation-title">Your rental summary is ready</h2>
      <p>This is a preview only. No rental was sent or saved, and no payment was collected.</p>
      <dl class="booking-confirmation__details">
        <div><dt>Customer</dt><dd>${escapeHTML(data.name)}</dd></div>
        <div><dt>Email</dt><dd>${escapeHTML(data.email)}</dd></div>
        <div><dt>Phone</dt><dd>${escapeHTML(data.phone)}</dd></div>
        <div><dt>Vehicle</dt><dd>${escapeHTML(vehicle.name)} · ${escapeHTML(vehicle.categoryLabel)}</dd></div>
        <div><dt>Pickup</dt><dd>${escapeHTML(formatDate(data.startDate))}</dd></div>
        <div><dt>Return</dt><dd>${escapeHTML(formatDate(data.endDate))}</dd></div>
        <div><dt>Rental duration</dt><dd>${days} day${days === 1 ? "" : "s"}</dd></div>
        <div><dt>Rental subtotal</dt><dd>${formatCurrency(vehicle.pricePerDay * days)}</dd></div>
        <div><dt>Refundable security deposit</dt><dd>${formatCurrency(vehicle.deposit)}</dd></div>
        <div class="booking-confirmation__total"><dt>Estimated amount due</dt><dd>${formatCurrency(amount)}</dd></div>
      </dl>
      <a class="button" href="${escapeHTML(rootPath)}pages/vehicles.html">Browse more vehicles</a>
    </section>
  `;
}

export function initializeBookingPage(rootPath) {
  const root = document.querySelector("[data-booking-page]");
  const content = root?.querySelector("[data-booking-content]");
  const state = root?.querySelector("[data-booking-state]");
  if (!content || !state) {
    throw new Error("The rental page is missing required content.");
  }

  const params = new URLSearchParams(window.location.search);
  const vehicle = demoVehicles.find((item) => item.id === params.get("vehicle"));
  if (!vehicle) {
    state.innerHTML = 'Choose an available vehicle before starting a rental. <a href="vehicles.html">Browse all vehicles</a>.';
    state.hidden = false;
    return;
  }
  let vehicleStatus;
  try {
    vehicleStatus = readVehicleStatuses([vehicle]).get(vehicle.id);
  } catch (error) {
    state.textContent = `Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`;
    state.hidden = false;
    return;
  }
  if (vehicleStatus !== "Available") {
    state.innerHTML = 'This vehicle is currently unavailable. <a href="vehicles.html">Choose an available vehicle</a>.';
    state.hidden = false;
    return;
  }

  const today = dateKey(new Date());
  const startDate = getInitialDate(params.get("startDate"), today);
  const suggestedEndDate = shiftDate(startDate, 1);
  const requestedEndDate = params.get("endDate");
  const endDate = isValidDate(requestedEndDate) && requestedEndDate > startDate
    ? requestedEndDate
    : suggestedEndDate;

  document.title = `Rent ${vehicle.name} | Ridewise`;
  content.innerHTML = renderBookingForm(vehicle, startDate, endDate);
  const image = content.querySelector("[data-booking-image]");
  image.addEventListener("error", () => {
    image.src = new URL("../../images/vehicle-placeholder.svg", import.meta.url).href;
  }, { once: true });

  const form = content.querySelector("[data-booking-form]");
  const startInput = form.elements.namedItem("startDate");
  const endInput = form.elements.namedItem("endDate");
  const durationOutput = content.querySelector("[data-booking-duration]");
  const subtotalOutput = content.querySelector("[data-booking-subtotal]");
  const totalOutput = content.querySelector("[data-booking-total]");
  const dateError = content.querySelector("[data-booking-date-error]");
  const submitButton = form.querySelector('button[type="submit"]');
  const availabilityBadge = content.querySelector("[data-booking-availability]");

  function refreshAvailability() {
    try {
      const available = readVehicleStatuses([vehicle]).get(vehicle.id) === "Available";
      submitButton.disabled = !available;
      availabilityBadge.textContent = available ? "Available" : "Unavailable";
      availabilityBadge.classList.toggle("ride-card__status--unavailable", !available);
      if (!available) {
        state.textContent = "This vehicle is no longer available. Choose another vehicle.";
        state.hidden = false;
      } else if (state.textContent.includes("no longer available") || state.textContent.includes("availability could not be checked")) {
        state.textContent = "";
        state.hidden = true;
      }
      return available;
    } catch (error) {
      submitButton.disabled = true;
      availabilityBadge.textContent = "Unavailable";
      availabilityBadge.classList.add("ride-card__status--unavailable");
      state.textContent = `Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`;
      state.hidden = false;
      return false;
    }
  }

  function updateEstimate() {
    const start = startInput.value;
    const end = endInput.value;
    const days = isValidDate(start) && isValidDate(end) ? getRentalDays(start, end) : 0;
    if (days < 1 || days > MAX_RENTAL_DAYS) {
      durationOutput.textContent = "—";
      subtotalOutput.textContent = "—";
      totalOutput.textContent = "—";
      dateError.textContent = days > MAX_RENTAL_DAYS
        ? `Choose a rental period of ${MAX_RENTAL_DAYS} days or fewer.`
        : "Choose a return date after the pickup date.";
      dateError.hidden = !start || !end;
      return false;
    }

    dateError.hidden = true;
    durationOutput.textContent = `${days} day${days === 1 ? "" : "s"}`;
    subtotalOutput.textContent = formatCurrency(vehicle.pricePerDay * days);
    totalOutput.textContent = formatCurrency(vehicle.pricePerDay * days + vehicle.deposit);
    return true;
  }

  startInput.addEventListener("change", () => {
    if (isValidDate(startInput.value)) {
      endInput.min = shiftDate(startInput.value, 1);
      if (!isValidDate(endInput.value) || endInput.value <= startInput.value) {
        endInput.value = endInput.min;
      }
    }
    updateEstimate();
  });
  endInput.addEventListener("change", updateEstimate);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!refreshAvailability() || !form.reportValidity() || !updateEstimate()) {
      return;
    }

    const formData = new FormData(form);
    renderConfirmation(content, vehicle, {
      name: String(formData.get("name")).trim(),
      email: String(formData.get("email")).trim(),
      phone: String(formData.get("phone")).trim(),
      startDate: startInput.value,
      endDate: endInput.value,
    }, getRentalDays(startInput.value, endInput.value), rootPath);
    state.textContent = "Demo rental summary displayed. No reservation was sent or saved.";
    state.hidden = false;
  });

  window.addEventListener("storage", (event) => {
    if (event.key === VEHICLE_AVAILABILITY_STORAGE_KEY) {
      refreshAvailability();
    }
  });
  updateEstimate();
}