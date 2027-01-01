import {
  createDemoPasswordRecord,
  DEMO_STAFF_SESSION_KEY,
  STAFF_ACCOUNTS_KEY,
  verifyDemoPassword,
} from "../services/demo-auth.js";
import { api, apiMediaUrl, getCurrentUser, getToken, logout } from "../services/api.js";
import { mapApiBooking, mapApiVehicle } from "../services/api-mappers.js";
import {
  SHARED_VEHICLE_STATUSES,
  readVehicleStatuses,
  saveVehicleStatus,
  seedVehicleStatuses,
} from "../services/vehicle-availability.js";
import { saveReturnPhotos } from "../services/return-photos.js";

const STORAGE_KEY = "ridewise-staff-dashboard-demo-v1";
const MANAGER_STORAGE_KEY = "ridewise-manager-dashboard-demo-v1";
const BOOKING_STATUSES = ["Pending", "Confirmed", "Rejected", "Active Rental", "Completed", "Cancelled", "Overdue"];
const VEHICLE_STATUSES = SHARED_VEHICLE_STATUSES;
const REPORT_STATUSES = ["Open", "In progress", "Resolved"];
const SECTION_TITLES = {
  overview: "Overview",
  bookings: "Rental management",
  vehicles: "Available vehicles",
  "vehicle-status": "Vehicle status",
  "damage-reports": "Damage reports",
  customers: "Customer management",
  profile: "Staff profile",
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatDate(value, options = { month: "short", day: "numeric", year: "numeric" }) {
  if (!value) {
    return "—";
  }

  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, options);
}

function localDateValue(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localDateTimeValue(date) {
  return `${localDateValue(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function getRentalDays(startDate, endDate) {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error("The rental dates are invalid.");
  }
  return Math.max(1, Math.round((end - start) / 86400000));
}

function statusClass(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function errorText(error) {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}

export function initializeStaffDashboard(rootPath) {
  const root = document.querySelector("[data-staff-dashboard]");
  if (!root) {
    throw new Error("The staff dashboard root element is missing.");
  }
  const currentUser = getCurrentUser();
  if (
    !getToken()
    || !currentUser
    || !["staff", "manager", "owner", "admin"].includes(String(currentUser.role).toLowerCase())
  ) {
    logout();
    window.location.replace(`${rootPath}pages/login.html`);
    return;
  }

  const toast = root.querySelector("[data-staff-toast]");
  const errorBanner = root.querySelector("[data-staff-error]");
  let toastTimeout;
  const showMessage = (message, isError = false) => {
    toast.textContent = message;
    toast.classList.toggle("staff-toast--error", isError);
    toast.hidden = false;
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      toast.hidden = true;
    }, 4500);
  };
  const showLoadError = (message) => {
    errorBanner.textContent = message;
    errorBanner.hidden = false;
  };

  let state = {
    bookings: [],
    vehicles: [],
    vehicleLoadError: "",
    vehicleAvailabilityLoading: false,
    fleetVehicles: [],
    fleetVehicleLoadError: "",
    damageReports: [],
    profile: {
      name: currentUser.fullName,
      email: currentUser.email,
      phone: "",
      photo: "",
    },
  };
  const imageFallbackUrl = new URL("../../images/vehicle-placeholder.svg", import.meta.url).href;
  const objectUrls = new Map();

  function saveDemoState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...state,
        bookings: [],
        profile: {},
      }));
      return true;
    } catch (error) {
      showMessage(`This demo change is only available until this page closes. ${errorText(error)}`, true);
      return false;
    }
  }

  function runDemoAction(button, action, successMessage) {
    if (button.disabled) {
      return;
    }

    const originalContent = button.innerHTML;
    button.disabled = true;
    button.textContent = "Saving…";
    window.setTimeout(async () => {
      try {
        await action();
        renderAll();
        const persisted = saveDemoState();
        if (persisted) {
          showMessage(successMessage);
        }
      } catch (error) {
        showMessage(errorText(error), true);
      } finally {
        button.disabled = false;
        button.innerHTML = originalContent;
      }
    }, 180);
  }

  function getBooking(bookingId) {
    const booking = state.bookings.find((item) => item.id === bookingId);
    if (!booking) {
      throw new Error("That rental is no longer available.");
    }
    return booking;
  }

  function getVehicle(vehicleId) {
    const vehicle = state.vehicles.find((item) => item.id === vehicleId);
    if (!vehicle) {
      throw new Error("That vehicle is no longer available.");
    }
    return vehicle;
  }

  function createRentalId() {
    const prefix = `BK-${Date.now()}`;
    let rentalId = prefix;
    let suffix = 1;
    while (state.bookings.some((booking) => booking.id === rentalId)) {
      rentalId = `${prefix}-${suffix}`;
      suffix += 1;
    }
    return rentalId;
  }

  function customerKey(customer) {
    return customer.email || customer.phone;
  }

  function getCustomerBookings(customer) {
    const key = customerKey(customer);
    return state.bookings.filter((booking) => customerKey(booking.customer) === key);
  }

  function renderOverview() {
    const today = new Date();
    const dateKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const metrics = {
      bookingsToday: state.bookings.filter((booking) => booking.startDate === dateKey && !["Rejected", "Cancelled"].includes(booking.status)).length,
      pending: state.bookings.filter((booking) => booking.status === "Pending").length,
      confirmed: state.bookings.filter((booking) => booking.status === "Confirmed").length,
      rented: state.bookings.filter((booking) => booking.status === "Active Rental").length,
      available: state.vehicles.length,
      returnsToday: state.bookings.filter((booking) => booking.status === "Active Rental" && booking.returnDate === dateKey).length,
    };

    for (const [name, value] of Object.entries(metrics)) {
      const element = root.querySelector(`[data-stat="${name}"]`);
      element.textContent = String(value);
    }

    root.querySelector("[data-pending-count]").textContent = String(metrics.pending);
    root.querySelector("[data-booking-total]").textContent = String(state.bookings.length);
    root.querySelector("[data-vehicle-total]").textContent = String(state.vehicles.length);
    root.querySelector("[data-today-label]").textContent = today.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });

    const firstName = state.profile.name.trim().split(/\s+/)[0] || "Staff";
    root.querySelector("[data-welcome-name]").textContent = firstName;
    root.querySelector("[data-staff-name]").textContent = state.profile.name;
    root.querySelector("[data-staff-avatar]").textContent = state.profile.name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();

    const pickups = state.bookings.filter((booking) => booking.startDate === dateKey && booking.status === "Confirmed");
    const returns = state.bookings.filter((booking) => booking.returnDate === dateKey && booking.status === "Active Rental");
    renderSchedule(root.querySelector("[data-pickup-schedule]"), pickups, "pickupTime", "Pickup");
    renderSchedule(root.querySelector("[data-return-schedule]"), returns, "returnTime", "Return");
    root.querySelector("[data-notification-summary]").textContent =
      `${metrics.pending} reservation${metrics.pending === 1 ? "" : "s"} need review; ${metrics.returnsToday} rental${metrics.returnsToday === 1 ? "" : "s"} due back today.`;
  }

  function renderSchedule(container, bookings, timeKey, label) {
    if (bookings.length === 0) {
      container.innerHTML = `<div class="staff-empty-inline">No ${label.toLowerCase()}s scheduled for today.</div>`;
      return;
    }

    container.innerHTML = bookings
      .sort((first, second) => String(first[timeKey] ?? "").localeCompare(String(second[timeKey] ?? "")))
      .map((booking) => `
        <div class="staff-schedule-item">
          <span class="staff-schedule-item__time">${escapeHTML(booking[timeKey] || "—")}</span>
          <span class="staff-schedule-item__details">
            <strong>${escapeHTML(booking.customer.name)}</strong>
            <small>${escapeHTML(booking.vehicleName)} · ${escapeHTML(booking.id)}</small>
          </span>
          <span class="staff-schedule-item__tag">${label}</span>
        </div>
      `).join("");
  }

  function renderBookings() {
    const query = root.querySelector("[data-booking-search]").value.trim().toLowerCase();
    const selectedStatus = root.querySelector("[data-booking-filter]").value;
    const sort = root.querySelector("[data-booking-sort]").value;
    for (const chip of root.querySelectorAll("[data-booking-status-chip]")) {
      const status = chip.dataset.bookingStatusChip;
      const count = status
        ? state.bookings.filter((booking) => booking.status === status).length
        : state.bookings.length;
      chip.querySelector("[data-booking-status-count]").textContent = String(count);
      const selected = status === selectedStatus;
      chip.classList.toggle("is-active", selected);
      chip.setAttribute("aria-pressed", String(selected));
    }
    const bookings = state.bookings.filter((booking) => {
      const searchable = `${booking.id} ${booking.customer.name} ${booking.customer.email} ${booking.customer.phone} ${booking.vehicleName}`.toLowerCase();
      return searchable.includes(query) && (!selectedStatus || booking.status === selectedStatus);
    }).sort((left, right) => {
      if (sort === "name-asc") {
        return left.customer.name.localeCompare(right.customer.name);
      }
      if (sort === "name-desc") {
        return right.customer.name.localeCompare(left.customer.name);
      }
      if (sort === "vehicle") {
        return left.vehicleName.localeCompare(right.vehicleName);
      }
      return right.startDate.localeCompare(left.startDate);
    });

    root.querySelector("[data-bookings-empty]").hidden = bookings.length > 0;
    root.querySelector("[data-bookings-table]").innerHTML = bookings.map((booking) => {
      const period = `${formatDate(booking.startDate, { month: "short", day: "numeric" })} – ${formatDate(booking.returnDate, { month: "short", day: "numeric", year: "numeric" })}`;
      const actions = booking.status === "Pending"
        ? `<button class="staff-small-button staff-small-button--approve" type="button" data-booking-action="confirm" data-booking-id="${escapeHTML(booking.id)}">Confirm</button>
           <button class="staff-small-button staff-small-button--reject" type="button" data-booking-action="reject" data-booking-id="${escapeHTML(booking.id)}">Reject</button>`
        : "";
      const returnAction = booking.status === "Active Rental"
        ? `<button class="staff-small-button staff-small-button--return" type="button" data-booking-action="return" data-booking-id="${escapeHTML(booking.id)}">Return</button>`
        : "";
      const pickupAction = booking.status === "Confirmed"
        ? `<button class="staff-small-button staff-small-button--approve" type="button" data-booking-action="pickup" data-booking-id="${escapeHTML(booking.id)}">Pickup</button>`
        : "";

      return `
        <tr>
          <td><span class="staff-table__primary">${escapeHTML(booking.id)}</span><span class="staff-table__secondary">${escapeHTML(booking.pickupLocation)}</span></td>
          <td><span class="staff-table__primary">${escapeHTML(booking.customer.name)}</span><span class="staff-table__secondary">${escapeHTML(booking.customer.email || booking.customer.phone)}</span></td>
          <td><span class="staff-table__primary">${escapeHTML(booking.vehicleName)}</span><span class="staff-table__secondary">${escapeHTML(booking.categoryLabel)}</span></td>
          <td>${escapeHTML(period)}</td>
          <td><span class="staff-status staff-status--${statusClass(booking.status)}">${escapeHTML(booking.status)}</span></td>
          <td><div class="staff-row-actions">
            <button class="staff-small-button" type="button" data-booking-action="details" data-booking-id="${escapeHTML(booking.id)}">Details</button>
            ${pickupAction}
            ${returnAction}
            ${actions}
          </div></td>
        </tr>
      `;
    }).join("");
  }

  function setOptions(select, options, emptyLabel, previousValue = select.value) {
    select.innerHTML = `<option value="">${emptyLabel}</option>${options.map((option) => `
      <option value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</option>
    `).join("")}`;
    if (options.some((option) => option.value === previousValue)) {
      select.value = previousValue;
    }
  }

  function renderHandoverOptions() {
    const returnSelect = root.querySelector("[data-return-booking]");
    const pickupSelect = root.querySelector("[data-pickup-booking]");
    const pickupOptions = state.bookings
      .filter((booking) => booking.status === "Confirmed")
      .map((booking) => ({
        value: booking.id,
        label: `${booking.id} · ${booking.customer.name} · ${booking.vehicleName}`,
      }));
    const returnOptions = state.bookings
      .filter((booking) => booking.status === "Active Rental")
      .map((booking) => ({
        value: booking.id,
        label: `${booking.id} · ${booking.customer.name} · ${booking.vehicleName}`,
      }));
    setOptions(pickupSelect, pickupOptions, pickupOptions.length ? "Select a confirmed rental" : "No confirmed rentals to pick up");
    setOptions(returnSelect, returnOptions, returnOptions.length ? "Select an active rental" : "No active rentals to return");
    updateReturnCustomerSummary();
  }

  function updateReturnCustomerSummary() {
    const bookingId = root.querySelector("[data-return-booking]").value;
    const booking = state.bookings.find((item) => item.id === bookingId);
    const customer = booking?.customer;
    const summary = root.querySelector("[data-return-customer-summary]");
    root.querySelector("[data-return-rental-dates]").hidden = !booking;
    if (!booking) {
      summary.textContent = "Select an active rental to review its pickup customer details.";
      return;
    }
    root.querySelector("[data-return-pickup-date]").textContent = formatDate(booking.startDate);
    root.querySelector("[data-return-date]").textContent = formatDate(booking.returnDate);
    summary.textContent = customer?.identityCardNumber
      ? `Pickup details · ${customer.name} · ${customer.phone} · ID ${customer.identityCardNumber} · ${booking.categoryLabel}`
      : "No customer identity details are recorded on this rental.";
  }

  function attachImageFallback(container) {
    for (const image of container.querySelectorAll("[data-staff-image]")) {
      const applyFallback = () => {
        image.src = imageFallbackUrl;
        image.removeAttribute("data-staff-image");
      };
      image.addEventListener("error", applyFallback, { once: true });
      if (image.complete && image.naturalWidth === 0) {
        applyFallback();
      }
    }
  }

  function renderVehicles() {
    const query = root.querySelector("[data-vehicle-search]").value.trim().toLowerCase();
    const category = root.querySelector("[data-vehicle-filter]").value;
    const vehicles = state.vehicles.filter((vehicle) => {
      const searchable = `${vehicle.name} ${vehicle.categoryLabel}`.toLowerCase();
      return searchable.includes(query)
        && (!category || vehicle.category === category);
    });

    root.querySelector("[data-vehicle-total]").textContent = String(state.vehicles.length);
    root.querySelector("[data-vehicles-empty]").hidden = vehicles.length > 0;
    root.querySelector("[data-vehicles-empty-message]").textContent = state.vehicleLoadError
      || (state.vehicles.length && !vehicles.length
        ? "No vehicles match the selected filter."
        : "No available motorcycles or bicycles for those dates.");
    root.querySelector("[data-vehicles-table]").innerHTML = vehicles.map((vehicle) => {
      const image = vehicle.photoPath ? apiMediaUrl(vehicle.photoPath) : imageFallbackUrl;
      const rates = vehicle.ratePlans.length
        ? vehicle.ratePlans.map((plan) => `
          <span class="staff-table__primary">${escapeHTML(plan.name)} · $${plan.pricePerDay.toFixed(2)} / 24h</span>
          <span class="staff-table__secondary">Deposit $${plan.deposit.toFixed(2)}</span>
        `).join("")
        : '<span class="staff-table__secondary">No rate plan configured</span>';

      return `
        <tr>
          <td><span class="staff-vehicle-cell"><img src="${escapeHTML(image)}" alt="" loading="lazy" data-staff-image><span><span class="staff-table__primary">${escapeHTML(vehicle.name)}</span><span class="staff-table__secondary">${escapeHTML(vehicle.plateNumber)}</span></span></span></td>
          <td>${escapeHTML(vehicle.categoryLabel)}</td>
          <td>${rates}</td>
          <td><span class="staff-status staff-status--available">Available</span></td>
        </tr>
      `;
    }).join("");
    attachImageFallback(root.querySelector("[data-vehicles-table]"));
  }

  function renderVehicleStatuses() {
    const query = root.querySelector("[data-vehicle-status-search]").value.trim().toLowerCase();
    const category = root.querySelector("[data-vehicle-status-filter]").value;
    const vehicles = state.fleetVehicles.filter((vehicle) => {
      const searchable = `${vehicle.name} ${vehicle.plateNumber} ${vehicle.categoryLabel}`.toLowerCase();
      return searchable.includes(query) && (!category || vehicle.category === category);
    });

    root.querySelector("[data-vehicle-status-total]").textContent = String(state.fleetVehicles.length);
    root.querySelector("[data-vehicle-status-empty]").hidden = vehicles.length > 0;
    root.querySelector("[data-vehicle-status-empty-message]").textContent =
      state.fleetVehicleLoadError
      || (state.fleetVehicles.length && !vehicles.length
        ? "No vehicles match the selected filter."
        : "Motorcycle and bicycle inventory will appear here.");
    root.querySelector("[data-vehicle-status-table]").innerHTML = vehicles.map((vehicle) => {
      const isRented = vehicle.status === "Rented";
      const statusOptions = isRented
        ? '<option value="rented" selected disabled>Rented</option>'
        : ["Available", "Maintenance", "Damaged", "Unavailable"].map((status) => `
          <option value="${status.toLowerCase()}" ${vehicle.status === status ? "selected" : ""}>${status}</option>
        `).join("");
      const currentStatus = vehicle.status.toLowerCase();

      return `
        <tr>
          <td><span class="staff-table__primary">${escapeHTML(vehicle.name)}</span><span class="staff-table__secondary">${escapeHTML(vehicle.plateNumber)}</span></td>
          <td>${escapeHTML(vehicle.categoryLabel)}</td>
          <td><span class="staff-status staff-status--${statusClass(vehicle.status)}">${escapeHTML(vehicle.status)}</span></td>
          <td><div class="staff-row-actions">
            <select aria-label="Update status for ${escapeHTML(vehicle.name)}" data-vehicle-status-select="${escapeHTML(vehicle.id)}" data-current-status="${escapeHTML(currentStatus)}" ${isRented ? "disabled" : ""}>${statusOptions}</select>
            <button class="staff-small-button" type="button" data-vehicle-status-save="${escapeHTML(vehicle.id)}" ${isRented ? "disabled title=\"Active rentals control the Rented status\"" : "disabled"}>Save</button>
          </div></td>
        </tr>
      `;
    }).join("");
  }

  function renderReservationVehicleOptions() {
    const selects = [...root.querySelectorAll("[data-reservation-vehicle]")];
    const selectedIds = selects.map((select) => select.value).filter(Boolean);
    const availableVehicles = state.vehicles.filter((vehicle) => vehicle.ratePlans.length);
    const addVehicleButton = root.querySelector("[data-add-reservation-vehicle]");
    const availabilityMessage = root.querySelector("[data-reservation-vehicle-message]");

    for (const select of selects) {
      const previousValue = select.value;
      const options = availableVehicles
        .filter((vehicle) => !selectedIds.includes(vehicle.id) || vehicle.id === previousValue)
        .map((vehicle) => ({
          value: vehicle.id,
          label: `${vehicle.name} · ${vehicle.categoryLabel} · ${vehicle.plateNumber}`,
        }));
      setOptions(
        select,
        options,
        options.length
          ? "Select an available vehicle"
          : state.vehicles.length
            ? "No rate plan configured for available vehicles"
            : "No vehicles available for those dates",
        previousValue,
      );
      renderReservationRatePlanOptions(select.closest(".staff-reservation-vehicle-row"));
      select.closest(".staff-reservation-vehicle-row")
        .querySelector("[data-remove-reservation-vehicle]").hidden = selects.length === 1;
    }

    const noMoreVehicles = selects.length >= availableVehicles.length;
    addVehicleButton.disabled = state.vehicleAvailabilityLoading || noMoreVehicles;

    if (state.vehicleAvailabilityLoading) {
      availabilityMessage.textContent = "Checking vehicle availability for these dates...";
    } else if (state.vehicleLoadError) {
      availabilityMessage.textContent = state.vehicleLoadError;
    } else if (availableVehicles.length === 0) {
      availabilityMessage.textContent = "No vehicles are available for the selected dates.";
    } else if (noMoreVehicles) {
      availabilityMessage.textContent = availableVehicles.length === 1
        ? "Only one vehicle is available for the selected dates."
        : `You can add up to ${availableVehicles.length} vehicles for the selected dates.`;
    } else {
      availabilityMessage.textContent = "";
    }
    availabilityMessage.hidden = !availabilityMessage.textContent;
  }

  function renderReservationRatePlanOptions(row) {
    const vehicleId = row.querySelector("[data-reservation-vehicle]").value;
    const vehicle = state.vehicles.find((item) => item.id === vehicleId);
    const plans = vehicle?.ratePlans ?? [];
    setOptions(
      row.querySelector("[data-reservation-rate-plan]"),
      plans.map((plan) => ({
        value: plan.id,
        label: `${plan.name} · $${plan.pricePerDay.toFixed(2)} / 24h · $${plan.deposit.toFixed(2)} deposit`,
      })),
      plans.length ? "Select a rate plan" : "Select a vehicle first",
    );
  }

  function renderDamageReports() {
    const container = root.querySelector("[data-damage-reports]");
    root.querySelector("[data-damage-empty]").hidden = state.damageReports.length > 0;
    for (const status of REPORT_STATUSES) {
      root.querySelector(`[data-damage-count="${CSS.escape(status)}"]`).textContent = String(
        state.damageReports.filter((report) => report.repairStatus === status).length,
      );
    }
    root.querySelector("[data-damage-total]").textContent =
      `${state.damageReports.length} report${state.damageReports.length === 1 ? "" : "s"}`;
    container.innerHTML = state.damageReports.map((report) => {
      const vehicle = state.vehicles.find((item) => item.id === report.vehicleId);
      return `
        <div class="staff-report-item">
          <div class="staff-report-item__top">
            <span class="staff-report-item__vehicle-icon"><i class="fa-solid fa-motorcycle" aria-hidden="true"></i></span>
            <div class="staff-report-item__heading">
              <strong>${escapeHTML(vehicle?.name || "Unknown vehicle")}</strong>
              <small>${escapeHTML(report.id)} · ${escapeHTML(formatDate(report.createdAt))}</small>
            </div>
            <span class="staff-status staff-status--${statusClass(report.repairStatus)}">${escapeHTML(report.repairStatus)}</span>
          </div>
          <p class="staff-report-item__description">${escapeHTML(report.description)}</p>
          <div class="staff-report-item__footer">
            <small class="staff-report-item__photos"><i class="fa-regular fa-image" aria-hidden="true"></i> ${report.photoNames?.length ? `${report.photoNames.length} photo name(s) · demo preview only` : "No photos attached"}</small>
            <div class="staff-report-item__controls">
              <select aria-label="Repair status for ${escapeHTML(report.id)}" data-report-status="${escapeHTML(report.id)}">
                ${REPORT_STATUSES.map((status) => `<option${report.repairStatus === status ? " selected" : ""}>${status}</option>`).join("")}
              </select>
              <button class="staff-small-button" type="button" data-report-update="${escapeHTML(report.id)}">Save status</button>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderDamageOptions() {
    const vehicleSelect = root.querySelector("[data-damage-vehicle]");
    const bookingSelect = root.querySelector("[data-damage-booking]");
    setOptions(vehicleSelect, state.vehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.name} · ${vehicle.categoryLabel}` })), "Select a vehicle");
    setOptions(bookingSelect, state.bookings.map((booking) => ({ value: booking.id, label: `${booking.id} · ${booking.customer.name}` })), "No related rental");
  }

  function listCustomers() {
    const customers = new Map();
    for (const booking of state.bookings) {
      const key = customerKey(booking.customer);
      if (key && !customers.has(key)) {
        customers.set(key, { ...booking.customer });
      }
    }
    return [...customers.values()];
  }

  function renderCustomers() {
    const query = root.querySelector("[data-customer-search]").value.trim().toLowerCase();
    const customers = listCustomers().filter((customer) =>
      `${customer.name} ${customer.email} ${customer.phone}`.toLowerCase().includes(query),
    );

    root.querySelector("[data-customers-empty]").hidden = customers.length > 0;
    root.querySelector("[data-customers-table]").innerHTML = customers.map((customer) => {
      const bookings = getCustomerBookings(customer)
        .sort((left, right) => right.startDate.localeCompare(left.startDate));
      return `
        <tr>
          <td><span class="staff-table__primary">${escapeHTML(customer.name)}</span><span class="staff-table__secondary">Customer record</span></td>
          <td><span class="staff-table__primary">${escapeHTML(customer.email || "Walk-in customer")}</span><span class="staff-table__secondary">${escapeHTML(customer.phone)}</span></td>
          <td>${bookings.length} rental${bookings.length === 1 ? "" : "s"}</td>
          <td><button class="staff-small-button" type="button" data-customer-details="${escapeHTML(customerKey(customer))}">View history</button></td>
        </tr>
      `;
    }).join("");
  }

  function renderProfile() {
    const form = root.querySelector("[data-profile-form]");
    form.elements.namedItem("name").value = state.profile.name;
    form.elements.namedItem("email").value = state.profile.email;
    form.elements.namedItem("phone").value = state.profile.phone;
  }

  function renderAll() {
    renderOverview();
    renderBookings();
    renderHandoverOptions();
    renderVehicles();
    renderVehicleStatuses();
    renderReservationVehicleOptions();
    renderDamageReports();
    renderDamageOptions();
    renderCustomers();
    renderProfile();
  }

  function openBookingDetails(booking) {
    const dialog = document.querySelector("[data-booking-dialog]");
    const details = dialog.querySelector("[data-booking-details]");
    const report = booking.paymentReport;
    details.innerHTML = `
      <span class="staff-overline">LIVE RENTAL · ${escapeHTML(booking.id)}</span>
      <h2>${escapeHTML(booking.customer.name)}</h2>
      <div class="staff-dialog__grid">
        <div class="staff-dialog__item"><small>Email</small><strong>${escapeHTML(booking.customer.email || "Not provided")}</strong></div>
        <div class="staff-dialog__item"><small>Phone</small><strong>${escapeHTML(booking.customer.phone)}</strong></div>
        <div class="staff-dialog__item"><small>Vehicle</small><strong>${escapeHTML(booking.vehicleName)} · ${escapeHTML(booking.categoryLabel)}</strong></div>
        <div class="staff-dialog__item"><small>Status</small><strong>${escapeHTML(booking.status)}</strong></div>
        <div class="staff-dialog__item"><small>Rental period</small><strong>${escapeHTML(formatDate(booking.startDate))} – ${escapeHTML(formatDate(booking.returnDate))}</strong></div>
        <div class="staff-dialog__item"><small>Pickup location</small><strong>${escapeHTML(booking.pickupLocation)}</strong></div>
        ${report ? `
          <div class="staff-dialog__item"><small>Rental price</small><strong>$${Number(report.rentalPrice).toFixed(2)}</strong></div>
          <div class="staff-dialog__item"><small>Deposit</small><strong>$${Number(report.depositAmount).toFixed(2)}</strong></div>
          <div class="staff-dialog__item"><small>Additional charges</small><strong>$${Number(report.additionalCharges).toFixed(2)}</strong></div>
          <div class="staff-dialog__item"><small>Total paid</small><strong>$${Number(report.totalAmountPaid).toFixed(2)} · ${escapeHTML(report.status)}</strong></div>
          <div class="staff-dialog__item"><small>Payment submitted</small><strong>${escapeHTML(formatDate(report.paymentDate))}</strong></div>
          <div class="staff-dialog__item"><small>Completed by</small><strong>${escapeHTML(report.staffName)}</strong></div>
          <div class="staff-dialog__item"><small>Return photos</small><strong>${escapeHTML(report.returnPhotoNames?.join(", ") || "None uploaded")}</strong></div>
        ` : ""}
      </div>
      <p class="staff-dialog__note">Rental and customer information is loaded from the backend.</p>
    `;
    dialog.showModal();
  }

  function showCustomerHistory(key) {
    const customer = listCustomers().find((item) => customerKey(item) === key);
    if (!customer) {
      showMessage("That customer is no longer available.", true);
      return;
    }

    const bookings = getCustomerBookings(customer);
    const dialog = document.querySelector("[data-booking-dialog]");
    const details = dialog.querySelector("[data-booking-details]");
    details.innerHTML = `
      <span class="staff-overline">CUSTOMER RENTAL HISTORY</span>
      <h2>${escapeHTML(customer.name)}</h2>
      <p class="staff-dialog__contact">${escapeHTML(customer.email || "Walk-in customer")} · ${escapeHTML(customer.phone)}</p>
      <div class="staff-customer-history">
        ${bookings.map((booking) => `
          <div class="staff-customer-history__item">
            <strong>${escapeHTML(booking.id)} · ${escapeHTML(booking.vehicleName)}</strong>
            <span>${escapeHTML(formatDate(booking.startDate))} – ${escapeHTML(formatDate(booking.returnDate))}</span>
            <span class="staff-status staff-status--${statusClass(booking.status)}">${escapeHTML(booking.status)}</span>
          </div>
        `).join("")}
      </div>
    `;
    dialog.showModal();
  }

  function setupPhotoPreview() {
    for (const input of root.querySelectorAll("[data-photo-input]")) {
      input.addEventListener("change", () => {
        const preview = root.querySelector(`[data-photo-preview="${input.dataset.photoInput}"]`);
        for (const url of objectUrls.get(input) ?? []) {
          URL.revokeObjectURL(url);
        }

        const urls = [];
        preview.innerHTML = [...input.files].map((file) => {
          const url = URL.createObjectURL(file);
          urls.push(url);
          return `<img src="${url}" alt="${escapeHTML(file.name)} preview">`;
        }).join("");
        objectUrls.set(input, urls);
      });
    }
  }

  function clearPhotoPreview(input) {
    for (const url of objectUrls.get(input) ?? []) {
      URL.revokeObjectURL(url);
    }
    objectUrls.delete(input);
    root.querySelector(`[data-photo-preview="${input.dataset.photoInput}"]`).replaceChildren();
  }

  async function refreshLiveBookings() {
    try {
      const result = await api.bookings();
      if (!Array.isArray(result.bookings)) {
        throw new Error("The backend returned an invalid rentals response.");
      }
      state.bookings = result.bookings.map(mapApiBooking);
      errorBanner.hidden = true;
      errorBanner.textContent = "";
    } catch (error) {
      state.bookings = [];
      showLoadError(`Live rentals could not be loaded. ${errorText(error)}`);
    }
    await refreshFleetVehicles();
    renderAll();
  }

  let fleetRequestSequence = 0;
  async function refreshFleetVehicles() {
    const requestSequence = ++fleetRequestSequence;
    try {
      const result = await api.vehicles();
      if (!Array.isArray(result.vehicles)) {
        throw new Error("The backend returned an invalid vehicle inventory response.");
      }
      if (requestSequence !== fleetRequestSequence) {
        return;
      }
      state.fleetVehicles = result.vehicles.map(mapApiVehicle);
      state.fleetVehicleLoadError = "";
    } catch (error) {
      if (requestSequence !== fleetRequestSequence) {
        return;
      }
      state.fleetVehicles = [];
      state.fleetVehicleLoadError = `Vehicle status could not be loaded. ${errorText(error)}`;
    }
    renderAll();
  }

  let vehicleRequestSequence = 0;
  async function refreshAvailableVehicles() {
    const requestSequence = ++vehicleRequestSequence;
    const form = root.querySelector("[data-reservation-form]");
    const pickupAt = form.elements.namedItem("pickupAt").value;
    const dueAt = form.elements.namedItem("dueAt").value;

    if (!pickupAt || !dueAt || dueAt <= pickupAt) {
      state.vehicles = [];
      state.vehicleAvailabilityLoading = false;
      state.vehicleLoadError = pickupAt && dueAt
        ? "Return time must be after pickup."
        : "";
      renderAll();
      return;
    }

    state.vehicleAvailabilityLoading = true;
    state.vehicleLoadError = "";
    renderReservationVehicleOptions();
    try {
      const result = await api.availableVehicles(pickupAt, dueAt);
      if (!Array.isArray(result.vehicles)) {
        throw new Error("The backend returned an invalid vehicle response.");
      }
      if (requestSequence !== vehicleRequestSequence) {
        return;
      }
      state.vehicles = result.vehicles.map(mapApiVehicle);
      state.vehicleAvailabilityLoading = false;
      state.vehicleLoadError = "";
    } catch (error) {
      if (requestSequence !== vehicleRequestSequence) {
        return;
      }
      state.vehicles = [];
      state.vehicleAvailabilityLoading = false;
      state.vehicleLoadError = `Available vehicles could not be loaded. ${errorText(error)}`;
    }
    renderAll();
  }

  function setupNewReservation() {
    const form = root.querySelector("[data-reservation-form]");
    const vehicleList = root.querySelector("[data-reservation-vehicles]");
    const vehicleTemplate = root.querySelector("[data-reservation-vehicle-template]");
    const reservationDialog = root.querySelector("[data-new-rent-dialog]");
    const pickupAt = form.elements.namedItem("pickupAt");
    const dueAt = form.elements.namedItem("dueAt");
    const pickupDefault = new Date();
    pickupDefault.setSeconds(0, 0);
    const returnDefault = new Date(pickupDefault);
    returnDefault.setDate(returnDefault.getDate() + 1);
    pickupAt.value = localDateTimeValue(pickupDefault);
    pickupAt.readOnly = true;
    dueAt.value = localDateTimeValue(returnDefault);

    const addVehicleRow = () => {
      vehicleList.append(vehicleTemplate.content.cloneNode(true));
      renderReservationVehicleOptions();
    };
    const resetVehicleRows = () => {
      vehicleList.replaceChildren();
      addVehicleRow();
    };

    const dateChanged = () => {
      dueAt.setCustomValidity("");
      void refreshAvailableVehicles();
    };
    dueAt.addEventListener("change", dateChanged);
    vehicleList.addEventListener("change", (event) => {
      if (event.target.matches("[data-reservation-vehicle]")) {
        renderReservationVehicleOptions();
      }
    });
    vehicleList.addEventListener("click", (event) => {
      if (!event.target.closest("[data-remove-reservation-vehicle]")) {
        return;
      }
      const rows = vehicleList.querySelectorAll(".staff-reservation-vehicle-row");
      if (rows.length > 1) {
        event.target.closest(".staff-reservation-vehicle-row").remove();
        renderReservationVehicleOptions();
      }
    });
    root.querySelector("[data-add-reservation-vehicle]").addEventListener("click", addVehicleRow);
    root.querySelector("[data-open-new-rent]").addEventListener("click", () => {
      reservationDialog.showModal();
      void refreshAvailableVehicles();
    });
    root.querySelector("[data-close-new-rent]").addEventListener("click", () => {
      reservationDialog.close();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) {
        return;
      }
      if (dueAt.value <= pickupAt.value) {
        dueAt.setCustomValidity("Return time must be after pickup.");
        form.reportValidity();
        dueAt.setCustomValidity("");
        return;
      }

      const data = new FormData(form);
      const selectedVehicles = [...vehicleList.querySelectorAll(".staff-reservation-vehicle-row")].map((row) => ({
        vehicleId: row.querySelector("[data-reservation-vehicle]").value,
        ratePlanId: row.querySelector("[data-reservation-rate-plan]").value,
      }));
      const validatedVehicles = [];
      const selectedVehicleIds = new Set();
      for (const selected of selectedVehicles) {
        const vehicle = state.vehicles.find((item) => item.id === selected.vehicleId);
        if (
          !vehicle
          || selectedVehicleIds.has(selected.vehicleId)
          || !vehicle.ratePlans.some((plan) => plan.id === selected.ratePlanId)
        ) {
          showMessage("Choose an available vehicle and its rate plan for each rental.", true);
          return;
        }
        selectedVehicleIds.add(selected.vehicleId);
        validatedVehicles.push({ ...selected, name: vehicle.name });
      }

      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      const startedRentals = [];
      const failedRentals = [];
      try {
        for (const rental of validatedVehicles) {
          try {
            const result = await api.startRental({
              fullName: String(data.get("fullName")).trim(),
              phone: String(data.get("phone")).trim(),
              email: String(data.get("email")).trim(),
              identityCardNumber: String(data.get("identityCardNumber")).trim(),
              vehicleId: rental.vehicleId,
              ratePlanId: rental.ratePlanId,
              paymentMethod: String(data.get("paymentMethod")),
              dueAt: dueAt.value,
            });
            if (!result.booking || result.booking.id == null) {
              throw new Error("The backend did not return the started rental.");
            }
            startedRentals.push({ id: result.booking.id, name: rental.name });
          } catch (error) {
            failedRentals.push({ name: rental.name, message: errorText(error) });
          }
        }

        await refreshLiveBookings();
        await refreshAvailableVehicles();
        resetVehicleRows();
        if (failedRentals.length) {
          const startedSummary = startedRentals.length
            ? `Started ${startedRentals.length} of ${validatedVehicles.length} rentals (${startedRentals.map((rental) => rental.id).join(", ")}). `
            : "No rentals were started. ";
          showMessage(
            `${startedSummary}Could not rent ${failedRentals.map((rental) => `${rental.name}: ${rental.message}`).join("; ")}`,
            true,
          );
        } else {
          showMessage(`Started ${startedRentals.length} rentals successfully (${startedRentals.map((rental) => rental.id).join(", ")}).`);
          for (const fieldName of ["fullName", "phone", "email", "identityCardNumber"]) {
            form.elements.namedItem(fieldName).value = "";
          }
          reservationDialog.close();
        }
      } catch (error) {
        showMessage(errorText(error), true);
      } finally {
        submit.disabled = false;
      }
    });

    addVehicleRow();
    void refreshAvailableVehicles();
  }

  function setupBookings() {
    root.querySelector("[data-booking-search]").addEventListener("input", renderBookings);
    root.querySelector("[data-booking-filter]").addEventListener("change", renderBookings);
    root.querySelector("[data-booking-sort]").addEventListener("change", renderBookings);
    for (const chip of root.querySelectorAll("[data-booking-status-chip]")) {
      chip.addEventListener("click", () => {
        root.querySelector("[data-booking-filter]").value = chip.dataset.bookingStatusChip;
        renderBookings();
      });
    }
    root.querySelector("[data-bookings-table]").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-booking-action]");
      if (!button) {
        return;
      }

      const booking = state.bookings.find((item) => item.id === button.dataset.bookingId);
      if (!booking) {
        showMessage("That rental is no longer available.", true);
        return;
      }
      if (button.dataset.bookingAction === "details") {
        openBookingDetails(booking);
        return;
      }
      if (button.dataset.bookingAction === "pickup") {
        if (booking.status !== "Confirmed") {
          showMessage("Only confirmed rentals can be picked up.", true);
          return;
        }
        root.querySelector("[data-pickup-booking]").value = booking.id;
        root.querySelector("[data-pickup-dialog]").showModal();
        return;
      }
      if (button.dataset.bookingAction === "return") {
        if (booking.status !== "Active Rental") {
          showMessage("Only active rentals can be returned.", true);
          return;
        }
        root.querySelector("[data-return-booking]").value = booking.id;
        updateReturnCustomerSummary();
        root.querySelector("[data-return-dialog]").showModal();
        return;
      }

      const action = button.dataset.bookingAction;
      const request = action === "confirm"
        ? api.confirmBooking
        : action === "reject"
          ? api.rejectBooking
          : null;
      if (!request || booking.status !== "Pending" || !window.confirm(`${action === "confirm" ? "Confirm" : "Reject"} rental ${booking.id}?`)) {
        return;
      }

      button.disabled = true;
      try {
        const result = await request(booking.id);
        await refreshLiveBookings();
        showMessage(result.message || `Rental ${booking.id} updated.`);
      } catch (error) {
        showMessage(errorText(error), true);
      } finally {
        button.disabled = false;
      }
    });
  }

  function setupHandover() {
    const pickupForm = root.querySelector("[data-pickup-form]");
    const pickupDate = pickupForm.elements.namedItem("pickupDate");
    const scheduledReturnDate = pickupForm.elements.namedItem("returnDate");
    pickupDate.addEventListener("change", () => {
      scheduledReturnDate.min = pickupDate.value;
    });
    pickupForm.addEventListener("submit", (event) => {
      event.preventDefault();
      scheduledReturnDate.min = pickupDate.value;
      if (!pickupForm.reportValidity()) {
        return;
      }

      const data = new FormData(pickupForm);
      const customerName = String(data.get("fullName")).trim();
      const customerPhone = String(data.get("phone")).trim();
      const identityCardNumber = String(data.get("identityCardNumber")).trim();
      if (customerName.length < 2 || !customerPhone || !identityCardNumber) {
        showMessage("Enter a customer name, phone number, and identity card number.", true);
        return;
      }
      if (String(data.get("returnDate")) < String(data.get("pickupDate"))) {
        scheduledReturnDate.setCustomValidity("Return date must be on or after the pickup date.");
        pickupForm.reportValidity();
        scheduledReturnDate.setCustomValidity("");
        return;
      }
      const vehicleId = String(data.get("vehicleId"));
      let sharedStatuses;
      try {
        sharedStatuses = readVehicleStatuses(state.vehicles);
      } catch (error) {
        showMessage(`Vehicle availability could not be checked. ${errorText(error)}`, true);
        return;
      }
      const vehicle = state.vehicles.find((item) =>
        item.id === vehicleId
        && item.status === "Available"
        && sharedStatuses.get(item.id) === "Available",
      );
      if (!vehicle) {
        showMessage("That vehicle is no longer available for pickup.", true);
        return;
      }
      const rentalId = createRentalId();
      if (!window.confirm(`Create rental ${rentalId} and record pickup?`)) {
        return;
      }

      runDemoAction(pickupForm.querySelector('button[type="submit"]'), () => {
        const booking = {
          id: rentalId,
          customer: {
            name: customerName,
            phone: customerPhone,
            identityCardNumber,
            email: "",
          },
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          categoryLabel: vehicle.categoryLabel,
          handoverVehicleType: vehicle.categoryLabel,
          startDate: String(data.get("pickupDate")),
          returnDate: String(data.get("returnDate")),
          pickupTime: new Date().toTimeString().slice(0, 5),
          status: "Active Rental",
          pickupLocation: "Staff handover",
          pickupRecordedAt: new Date().toISOString(),
          pickupCondition: String(data.get("condition")),
          documentsVerified: data.get("documentsVerified") === "on",
        };
        saveVehicleStatus(vehicle.id, "Rented");
        state.bookings.unshift(booking);
        vehicle.status = "Rented";
        scheduledReturnDate.min = "";
        pickupForm.reset();
      }, `Rental ${rentalId} created and pickup recorded.`);
    });

    const returnForm = root.querySelector("[data-return-form]");
    root.querySelector("[data-return-booking]").addEventListener("change", updateReturnCustomerSummary);
    const conditionInput = returnForm.elements.namedItem("condition");
    const damageDescription = returnForm.elements.namedItem("damageDescription");
    const damageField = root.querySelector("[data-return-damage-field]");
    conditionInput.addEventListener("change", () => {
      const isDamaged = conditionInput.value === "Damaged";
      damageDescription.required = isDamaged;
      damageField.hidden = !isDamaged;
    });
    returnForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const isDamaged = conditionInput.value === "Damaged";
      damageDescription.required = isDamaged;
      damageField.hidden = !isDamaged;
      if (!returnForm.reportValidity()) {
        return;
      }

      const data = new FormData(returnForm);
      const booking = getBooking(String(data.get("bookingId")));
      if (booking.status !== "Active Rental" || booking.paymentReport) {
        showMessage("Only active rentals can be returned.", true);
        return;
      }
      const actualReturnDate = localDateValue();
      if (booking.startDate && actualReturnDate < booking.startDate) {
        showMessage("Return date cannot be before the pickup date.", true);
        return;
      }
      const damaged = data.get("condition") === "Damaged";
      const additionalChargesInput = String(data.get("extraCharges") || "").trim();
      const additionalCharges = Number(additionalChargesInput);
      if (!additionalChargesInput || !Number.isFinite(additionalCharges) || additionalCharges < 0) {
        showMessage("Enter a valid non-negative additional charge.", true);
        return;
      }
      const photoFiles = [...(returnForm.elements.namedItem("photos").files ?? [])];
      if (photoFiles.some((file) => !file.type.startsWith("image/"))) {
        showMessage("Return condition attachments must be image files.", true);
        return;
      }
      const vehicle = getVehicle(booking.vehicleId);
      let rentalDays;
      try {
        rentalDays = getRentalDays(booking.startDate, booking.returnDate);
      } catch (error) {
        showMessage(errorText(error), true);
        return;
      }
      const dailyRate = Number(vehicle.pricePerDay);
      const depositAmount = Number(vehicle.deposit || 0);
      if (!Number.isFinite(dailyRate) || dailyRate < 0 || !Number.isFinite(depositAmount) || depositAmount < 0) {
        showMessage("The vehicle rental price or deposit is invalid.", true);
        return;
      }
      const rentalPrice = Math.round(dailyRate * rentalDays * 100) / 100;
      const roundedAdditionalCharges = Math.round(additionalCharges * 100) / 100;
      const totalAmountPaid = Math.round((rentalPrice + depositAmount + roundedAdditionalCharges) * 100) / 100;
      if (!window.confirm(`Complete the return and submit a payment of $${totalAmountPaid.toFixed(2)} for ${booking.id}?`)) {
        return;
      }

      runDemoAction(returnForm.querySelector('button[type="submit"]'), async () => {
        const currentBooking = getBooking(booking.id);
        if (currentBooking.status !== "Active Rental" || currentBooking.paymentReport) {
          throw new Error("This rental has already been returned or paid.");
        }
        const returnPhotoNames = await saveReturnPhotos(booking.id, photoFiles);
        const submittedAt = new Date();
        const nextStatus = damaged ? "Damaged" : "Available";
        saveVehicleStatus(vehicle.id, nextStatus);
        const returnCondition = String(data.get("condition"));
        const returnDamageDescription = damaged ? String(data.get("damageDescription")).trim() : "";
        const paymentReport = {
          id: `PAY-${booking.id}-RETURN`,
          bookingId: booking.id,
          customer: clone(booking.customer),
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          categoryLabel: vehicle.categoryLabel,
          rentalDays,
          dailyRate,
          rentalPrice,
          depositAmount,
          additionalCharges: roundedAdditionalCharges,
          totalAmountPaid,
          status: "Paid",
          paymentDate: localDateValue(submittedAt),
          submittedAt: submittedAt.toISOString(),
          staffName: state.profile.name,
          staffEmail: state.profile.email,
          returnCondition,
          returnDamageDescription,
          returnPhotoNames,
        };
        currentBooking.status = "Completed";
        currentBooking.actualReturnDate = actualReturnDate;
        currentBooking.returnRecordedAt = submittedAt.toISOString();
        currentBooking.returnCondition = returnCondition;
        currentBooking.extraCharges = roundedAdditionalCharges;
        currentBooking.returnDamageDescription = returnDamageDescription;
        currentBooking.returnPhotoNames = returnPhotoNames;
        currentBooking.paymentReport = paymentReport;
        vehicle.status = nextStatus;
        if (damaged) {
          state.damageReports.unshift({
            id: `DR-${Date.now().toString().slice(-6)}`,
            vehicleId: vehicle.id,
            bookingId: booking.id,
            description: returnDamageDescription,
            repairStatus: "Open",
            createdAt: localDateValue(submittedAt),
            photoNames: returnPhotoNames,
          });
        }
        returnForm.reset();
        damageDescription.required = false;
        damageField.hidden = true;
        clearPhotoPreview(returnForm.elements.namedItem("photos"));
      }, `Return and payment report saved for ${booking.id}. Total paid: $${totalAmountPaid.toFixed(2)}.`);
    });
  }

  function setupLiveHandover() {
    const pickupForm = root.querySelector("[data-pickup-form]");
    const pickupDialog = root.querySelector("[data-pickup-dialog]");
    root.querySelector("[data-close-pickup-dialog]").addEventListener("click", () => {
      pickupDialog.close();
    });
    pickupForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!pickupForm.reportValidity()) {
        return;
      }
      const bookingId = String(new FormData(pickupForm).get("bookingId"));
      const booking = state.bookings.find((item) => item.id === bookingId);
      if (!booking || booking.status !== "Confirmed") {
        showMessage("Select a confirmed rental before recording pickup.", true);
        return;
      }
      const note = String(new FormData(pickupForm).get("note") || "").trim();
      const submit = pickupForm.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await api.pickupBooking(booking.id, note);
        await refreshLiveBookings();
        pickupForm.reset();
        showMessage(result.message || `Pickup recorded for rental ${booking.id}.`);
        pickupDialog.close();
      } catch (error) {
        showMessage(errorText(error), true);
      } finally {
        submit.disabled = false;
      }
    });

    const returnForm = root.querySelector("[data-return-form]");
    const returnDialog = root.querySelector("[data-return-dialog]");
    root.querySelector("[data-close-return-dialog]").addEventListener("click", () => {
      returnDialog.close();
    });
    const conditionInput = returnForm.elements.namedItem("condition");
    const damageDescription = returnForm.elements.namedItem("damageDescription");
    const damageField = root.querySelector("[data-return-damage-field]");
    conditionInput.addEventListener("change", () => {
      const isDamaged = conditionInput.value === "Damaged";
      damageDescription.required = isDamaged;
      damageField.hidden = !isDamaged;
    });
    returnForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const isDamaged = conditionInput.value === "Damaged";
      damageDescription.required = isDamaged;
      damageField.hidden = !isDamaged;
      if (!returnForm.reportValidity()) {
        return;
      }

      const data = new FormData(returnForm);
      const booking = state.bookings.find((item) => item.id === String(data.get("bookingId")));
      if (!booking || booking.status !== "Active Rental") {
        showMessage("Only active rentals can be returned.", true);
        return;
      }
      const extraCharges = Number(data.get("extraCharges"));
      if (!Number.isFinite(extraCharges) || extraCharges < 0) {
        showMessage("Enter a valid non-negative additional charge.", true);
        return;
      }
      const damageNote = isDamaged ? String(data.get("damageDescription")).trim() : "";
      const method = String(data.get("method") || "");
      if (extraCharges > 0 && !method) {
        showMessage("Choose how the additional charge was collected.", true);
        return;
      }
      if (!window.confirm(`Record the return for rental ${booking.id}${extraCharges > 0 ? ` and record $${extraCharges.toFixed(2)} in additional charges` : ""}?`)) {
        return;
      }

      const submit = returnForm.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const result = await api.returnBooking(booking.id, {
          note: damageNote || "Return recorded by staff",
          damageNote,
          extraCharges,
          method,
        });
        await refreshLiveBookings();
        returnForm.reset();
        damageDescription.required = false;
        damageField.hidden = true;
        updateReturnCustomerSummary();
        const refund = Number(result.depositRefundAmount);
        showMessage(
          `Return recorded for ${booking.id}. Deposit refund: $${Number.isFinite(refund) ? refund.toFixed(2) : "0.00"}.`,
        );
        returnDialog.close();
      } catch (error) {
        showMessage(errorText(error), true);
      } finally {
        submit.disabled = false;
      }
    });
  }

  function setupVehicles() {
    root.querySelector("[data-vehicle-search]").addEventListener("input", renderVehicles);
    root.querySelector("[data-vehicle-filter]").addEventListener("change", renderVehicles);
    root.querySelector("[data-vehicle-status-search]").addEventListener("input", renderVehicleStatuses);
    root.querySelector("[data-vehicle-status-filter]").addEventListener("change", renderVehicleStatuses);
    const statusTable = root.querySelector("[data-vehicle-status-table]");
    statusTable.addEventListener("change", (event) => {
      const select = event.target.closest("[data-vehicle-status-select]");
      if (!select) {
        return;
      }
      const saveButton = select.closest("tr").querySelector("[data-vehicle-status-save]");
      saveButton.disabled = select.disabled || select.value === select.dataset.currentStatus;
    });
    statusTable.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-vehicle-status-save]");
      if (!button || button.disabled) {
        return;
      }
      const select = button.closest("tr").querySelector("[data-vehicle-status-select]");
      const vehicle = state.fleetVehicles.find((item) => item.id === button.dataset.vehicleStatusSave);
      if (!select || !vehicle || !["available", "maintenance", "damaged", "unavailable"].includes(select.value)) {
        showMessage("Choose a valid operating status for this vehicle.", true);
        return;
      }

      const nextStatus = select.value;
      button.disabled = true;
      button.textContent = "Saving…";
      try {
        await api.updateVehicleStatus(vehicle.id, nextStatus);
        await Promise.all([refreshFleetVehicles(), refreshAvailableVehicles()]);
        showMessage(`${vehicle.name} status updated to ${nextStatus}.`);
      } catch (error) {
        showMessage(errorText(error), true);
        await refreshFleetVehicles();
      } finally {
        if (button.isConnected) {
          button.textContent = "Save";
        }
      }
    });
  }

  function setupDamageReports() {
    const damageForm = root.querySelector("[data-damage-form]");
    damageForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!damageForm.reportValidity()) {
        return;
      }

      const data = new FormData(damageForm);
      const vehicle = getVehicle(String(data.get("vehicleId")));
      const report = {
        id: `DR-${Date.now().toString().slice(-6)}`,
        vehicleId: vehicle.id,
        bookingId: String(data.get("bookingId") || ""),
        description: String(data.get("description")).trim(),
        repairStatus: "Open",
        createdAt: new Date().toISOString().slice(0, 10),
        photoNames: [...(damageForm.elements.namedItem("photos").files ?? [])].map((file) => file.name),
      };

      runDemoAction(damageForm.querySelector('button[type="submit"]'), () => {
        if (!report.description) {
          throw new Error("Enter a damage description before saving the report.");
        }
        saveVehicleStatus(vehicle.id, "Damaged");
        state.damageReports.unshift(report);
        vehicle.status = "Damaged";
        damageForm.reset();
      }, `Damage report ${report.id} saved in demo mode.`);
    });

    root.querySelector("[data-damage-reports]").addEventListener("click", (event) => {
      const button = event.target.closest("[data-report-update]");
      if (!button) {
        return;
      }
      const report = state.damageReports.find((item) => item.id === button.dataset.reportUpdate);
      const select = root.querySelector(`[data-report-status="${CSS.escape(button.dataset.reportUpdate)}"]`);
      if (!report || !select || !REPORT_STATUSES.includes(select.value)) {
        showMessage("That damage report is no longer available.", true);
        return;
      }
      const nextStatus = select.value;
      runDemoAction(button, () => {
        report.repairStatus = nextStatus;
      }, `Repair status updated to ${nextStatus.toLowerCase()}.`);
    });
  }

  function setupCustomers() {
    root.querySelector("[data-customer-search]").addEventListener("input", renderCustomers);
    root.querySelector("[data-customers-table]").addEventListener("click", (event) => {
      const button = event.target.closest("[data-customer-details]");
      if (button) {
        showCustomerHistory(button.dataset.customerDetails);
      }
    });
  }

  function setupProfile() {
    root.querySelector("[data-profile-form]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) {
        return;
      }
      const data = new FormData(form);
      runDemoAction(form.querySelector('button[type="submit"]'), () => {
        const profile = {
          name: String(data.get("name")).trim(),
          email: String(data.get("email")).trim(),
          phone: String(data.get("phone")).trim(),
        };

        const sessionValue = window.sessionStorage.getItem(DEMO_STAFF_SESSION_KEY);
        const session = sessionValue ? JSON.parse(sessionValue) : null;
        if (sessionValue && (!session || typeof session !== "object" || typeof session.email !== "string")) {
          throw new Error("The local demo staff session has an invalid format.");
        }

        const accountValue = window.localStorage.getItem(STAFF_ACCOUNTS_KEY);
        const staffEmail = session?.email || state.profile.email;
        if (accountValue) {
          const accounts = JSON.parse(accountValue);
          if (!Array.isArray(accounts)) {
            throw new Error("Saved demo staff accounts have an invalid format.");
          }
          const account = accounts.find((candidate) =>
            candidate &&
            ((typeof session?.id === "string" && candidate.id === session.id) ||
              (typeof candidate.email === "string" &&
                candidate.email.trim().toLowerCase() === staffEmail.trim().toLowerCase()))
          );
          if (account) {
            account.name = profile.name;
            account.phone = profile.phone;
            window.localStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(accounts));
          }
        }

        const managerValue = window.localStorage.getItem(MANAGER_STORAGE_KEY);
        if (managerValue) {
          const managerState = JSON.parse(managerValue);
          if (!managerState || !Array.isArray(managerState.staff)) {
            throw new Error("Saved manager staff data has an invalid format.");
          }
          const member = managerState.staff.find((candidate) =>
            candidate &&
            typeof candidate.email === "string" &&
            candidate.email.trim().toLowerCase() === staffEmail.trim().toLowerCase()
          );
          if (member) {
            member.name = profile.name;
            member.phone = profile.phone;
            window.localStorage.setItem(MANAGER_STORAGE_KEY, JSON.stringify(managerState));
          }
        }

        state.profile = profile;
        if (session) {
          window.sessionStorage.setItem(
            DEMO_STAFF_SESSION_KEY,
            JSON.stringify({ ...session, ...profile }),
          );
        }
      }, "Demo profile updated in this browser.");
    });

    root.querySelector("[data-password-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const currentPassword = form.elements.namedItem("currentPassword");
      const newPassword = form.elements.namedItem("newPassword");
      const confirmPassword = form.elements.namedItem("confirmPassword");
      confirmPassword.setCustomValidity(newPassword.value === confirmPassword.value ? "" : "The passwords do not match.");
      const isValid = form.reportValidity();
      confirmPassword.setCustomValidity("");
      if (!isValid) {
        return;
      }

      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        const session = JSON.parse(window.sessionStorage.getItem(DEMO_STAFF_SESSION_KEY) || "null");
        if (!session || typeof session.email !== "string") {
          showMessage("Password changes are unavailable for database-managed accounts in this demo.", true);
          return;
        }

        const accounts = JSON.parse(window.localStorage.getItem(STAFF_ACCOUNTS_KEY) || "[]");
        if (!Array.isArray(accounts)) {
          throw new Error("Saved demo staff accounts have an invalid format.");
        }
        const account = accounts.find((candidate) =>
          candidate &&
          ((typeof session.id === "string" && candidate.id === session.id) ||
            (typeof candidate.email === "string" &&
              candidate.email.trim().toLowerCase() === session.email.trim().toLowerCase()))
        );
        if (!account || account.active !== true) {
          throw new Error("This active local demo staff account could not be found.");
        }
        if (!(await verifyDemoPassword(currentPassword.value, account.passwordRecord))) {
          showMessage("The current password is incorrect.", true);
          currentPassword.focus();
          return;
        }

        account.passwordRecord = await createDemoPasswordRecord(newPassword.value);
        window.localStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(accounts));
        form.reset();
        showMessage("Password changed for this browser demo account.");
      } catch (error) {
        showMessage(`Could not change password. ${errorText(error)}`, true);
      } finally {
        submit.disabled = false;
      }
    });
  }

  function setupNavigation() {
    const sidebar = root.querySelector(".staff-sidebar");
    const toggle = root.querySelector("[data-sidebar-toggle]");
    const scrim = root.querySelector("[data-sidebar-scrim]");
    const title = root.querySelector("[data-current-section-title]");

    const closeSidebar = () => {
      sidebar.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open staff navigation");
      scrim.hidden = true;
    };

    toggle.addEventListener("click", () => {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      toggle.setAttribute("aria-label", expanded ? "Open staff navigation" : "Close staff navigation");
      sidebar.classList.toggle("is-open", !expanded);
      scrim.hidden = expanded;
    });
    scrim.addEventListener("click", closeSidebar);

    const setActiveSection = (sectionId) => {
      title.textContent = SECTION_TITLES[sectionId] || SECTION_TITLES.overview;
      for (const link of root.querySelectorAll("[data-section-link]")) {
        if (link.dataset.sectionLink === sectionId) {
          link.setAttribute("aria-current", "page");
        } else {
          link.removeAttribute("aria-current");
        }
      }
    };

    for (const link of root.querySelectorAll("[data-section-link]")) {
      link.addEventListener("click", () => {
        setActiveSection(link.dataset.sectionLink);
        closeSidebar();
      });
    }

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        const visibleSection = entries.find((entry) => entry.isIntersecting);
        if (visibleSection) {
          setActiveSection(visibleSection.target.dataset.staffSection);
        }
      }, { rootMargin: "-20% 0px -68% 0px" });
      for (const section of root.querySelectorAll("[data-staff-section]")) {
        observer.observe(section);
      }
    }

    root.querySelector("[data-profile-shortcut]").addEventListener("click", () => {
      root.querySelector("#profile").scrollIntoView({ behavior: "smooth" });
      window.location.hash = "profile";
    });

    const notificationsButton = root.querySelector("[data-notifications-toggle]");
    const notifications = root.querySelector("#staff-notifications");
    notificationsButton.addEventListener("click", () => {
      const expanded = notificationsButton.getAttribute("aria-expanded") === "true";
      notificationsButton.setAttribute("aria-expanded", String(!expanded));
      notifications.hidden = expanded;
    });

    root.querySelector("[data-logout]").addEventListener("click", () => {
      if (window.confirm("Sign out of your staff account?")) {
        logout();
        window.location.href = `${rootPath}pages/login.html`;
      }
    });
  }

  root.querySelector("[data-footer-year]").textContent = String(new Date().getFullYear());
  renderAll();
  setupBookings();
  setupNewReservation();
  setupLiveHandover();
  setupVehicles();
  setupDamageReports();
  setupCustomers();
  setupProfile();
  setupPhotoPreview();
  setupNavigation();
  attachImageFallback(root);
  refreshLiveBookings();
}
