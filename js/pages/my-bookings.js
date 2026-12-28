import { demoVehicles } from "../data/vehicles.js";

const DEMO_BOOKINGS = [
  { id: "BK-1042", vehicleId: "city-motorcycle", pickupOffset: 4, returnOffset: 7, status: "Confirmed", paymentStatus: "Paid" },
  { id: "BK-1028", vehicleId: "parkside-bicycle", pickupOffset: -18, returnOffset: -16, status: "Completed", paymentStatus: "Paid" },
  { id: "BK-0976", vehicleId: "electric-bicycle", pickupOffset: -42, returnOffset: -40, status: "Cancelled", paymentStatus: "Refunded" },
];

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

function dateOffset(offset) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function createDemoBookings() {
  return DEMO_BOOKINGS.map(({ id, vehicleId, pickupOffset, returnOffset, status, paymentStatus }) => {
    const vehicle = demoVehicles.find((item) => item.id === vehicleId);
    const pickupDate = dateOffset(pickupOffset);
    const returnDate = dateOffset(returnOffset);
    const rentalDays = getRentalDays(pickupDate, returnDate);
    return {
      id,
      vehicleName: vehicle.name,
      brand: vehicle.brand,
      model: vehicle.model,
      categoryLabel: vehicle.categoryLabel,
      image: vehicle.image,
      pickupDate,
      returnDate,
      totalPrice: vehicle.pricePerDay * rentalDays + vehicle.deposit,
      paymentStatus,
      status,
    };
  });
}

function parseDateOnly(value, fieldName) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`A booking has an invalid ${fieldName}.`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`A booking has an invalid ${fieldName}.`);
  }
  return value;
}

function normalizeBookings(value) {
  if (!Array.isArray(value)) {
    throw new Error("The configured booking response mapper must return an array.");
  }

  return value.map((booking) => {
    if (!booking || typeof booking !== "object") {
      throw new Error("The configured booking response mapper returned an invalid booking.");
    }
    const textFields = ["id", "vehicleName", "brand", "model", "categoryLabel", "paymentStatus", "status"];
    for (const field of textFields) {
      if (typeof booking[field] !== "string" || !booking[field].trim()) {
        throw new Error(`A mapped booking is missing ${field}.`);
      }
    }

    const pickupDate = parseDateOnly(booking.pickupDate, "pickup date");
    const returnDate = parseDateOnly(booking.returnDate, "return date");
    if (returnDate <= pickupDate) {
      throw new Error("A booking return date must be after its pickup date.");
    }
    if (typeof booking.totalPrice !== "number" || !Number.isFinite(booking.totalPrice) || booking.totalPrice < 0) {
      throw new Error("A mapped booking has an invalid total price.");
    }

    return {
      id: booking.id.trim(),
      vehicleName: booking.vehicleName.trim(),
      brand: booking.brand.trim(),
      model: booking.model.trim(),
      categoryLabel: booking.categoryLabel.trim(),
      image: typeof booking.image === "string" && booking.image.trim() ? booking.image.trim() : "",
      pickupDate,
      returnDate,
      totalPrice: booking.totalPrice,
      paymentStatus: booking.paymentStatus.trim(),
      status: booking.status.trim(),
    };
  });
}

function getRentalDays(pickupDate, returnDate) {
  const pickup = Date.parse(`${pickupDate}T00:00:00Z`);
  const returned = Date.parse(`${returnDate}T00:00:00Z`);
  return Math.max(1, Math.round((returned - pickup) / 86400000));
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function statusClass(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function canCancel(booking) {
  return ["pending", "confirmed"].includes(booking.status.toLowerCase());
}

function renderBookingCard(booking, fallbackImageUrl) {
  const duration = getRentalDays(booking.pickupDate, booking.returnDate);
  const cancellable = canCancel(booking);
  const status = statusClass(booking.status);
  const paymentStatus = statusClass(booking.paymentStatus);

  return `
    <article class="booking-card" data-booking-id="${escapeHTML(booking.id)}">
      <div class="booking-card__image">
        <img src="${escapeHTML(booking.image || fallbackImageUrl)}" alt="${escapeHTML(booking.vehicleName)}, ${escapeHTML(booking.categoryLabel.toLowerCase())}" loading="lazy" data-booking-image>
        <span class="booking-card__status booking-card__status--${status}">${escapeHTML(booking.status)}</span>
      </div>
      <div class="booking-card__body">
        <div class="booking-card__vehicle">
          <span class="ride-card__category">${escapeHTML(booking.categoryLabel)}</span>
          <h3>${escapeHTML(booking.vehicleName)}</h3>
          <p>${escapeHTML(booking.brand)} · ${escapeHTML(booking.model)}</p>
        </div>
        <dl class="booking-card__details">
          <div><dt>Rental ID</dt><dd>${escapeHTML(booking.id)}</dd></div>
          <div><dt>Pickup date</dt><dd>${formatDate(booking.pickupDate)}</dd></div>
          <div><dt>Return date</dt><dd>${formatDate(booking.returnDate)}</dd></div>
          <div><dt>Rental duration</dt><dd>${duration} ${duration === 1 ? "day" : "days"}</dd></div>
          <div><dt>Total price</dt><dd>${formatPrice(booking.totalPrice)}</dd></div>
          <div><dt>Payment status</dt><dd><span class="booking-payment booking-payment--${paymentStatus}">${escapeHTML(booking.paymentStatus)}</span></dd></div>
        </dl>
        <div class="booking-card__actions">
          <button class="button button--outline" type="button" data-view-booking="${escapeHTML(booking.id)}">Rental Information</button>
          <button class="button button--outline booking-button--danger" type="button" data-cancel-booking="${escapeHTML(booking.id)}"${cancellable ? "" : " disabled"}>${cancellable ? "Cancel Rental" : "Not Cancellable"}</button>
          <button class="button" type="button" data-download-receipt="${escapeHTML(booking.id)}">Download Receipt</button>
        </div>
      </div>
    </article>
  `;
}

function isUpcoming(booking, today) {
  return canCancel(booking) && booking.pickupDate >= today;
}

export function initializeMyBookingsPage() {
  const root = document.querySelector("[data-my-bookings-page]");
  const loading = root?.querySelector("[data-bookings-loading]");
  const notice = root?.querySelector("[data-bookings-notice]");
  const error = root?.querySelector("[data-bookings-error]");
  const empty = root?.querySelector("[data-bookings-empty]");
  const list = root?.querySelector("[data-bookings-list]");
  const detailsDialog = root?.querySelector("[data-booking-details-dialog]");
  const detailsBody = root?.querySelector("[data-booking-details-body]");
  const cancelDialog = root?.querySelector("[data-cancel-booking-dialog]");
  const cancelMessage = root?.querySelector("[data-cancel-booking-message]");
  const confirmCancel = root?.querySelector("[data-confirm-cancel]");

  if (!root || !loading || !notice || !error || !empty || !list || !(detailsDialog instanceof HTMLDialogElement) || !detailsBody || !(cancelDialog instanceof HTMLDialogElement) || !cancelMessage || !confirmCancel) {
    throw new Error("The My Rentals page is missing required content.");
  }

  const statistics = Object.fromEntries(
    [...root.querySelectorAll("[data-booking-stat]")].map((element) => [element.dataset.bookingStat, element]),
  );
  const fallbackImageUrl = new URL("../../images/vehicle-placeholder.svg", import.meta.url).href;
  const state = { bookings: [], mode: "loading", pendingCancelId: null };

  function setNotice(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }

  function setError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function updateStatistics() {
    const today = dateOffset(0);
    statistics.total.textContent = String(state.bookings.length);
    statistics.upcoming.textContent = String(state.bookings.filter((booking) => isUpcoming(booking, today)).length);
    statistics.completed.textContent = String(state.bookings.filter((booking) => booking.status.toLowerCase() === "completed").length);
    statistics.cancelled.textContent = String(state.bookings.filter((booking) => booking.status.toLowerCase() === "cancelled").length);
  }

  function render() {
    updateStatistics();
    loading.hidden = true;
    const hasBookings = state.bookings.length > 0;
    empty.hidden = hasBookings;
    list.hidden = !hasBookings;
    if (!hasBookings) {
      list.replaceChildren();
      return;
    }
    list.innerHTML = state.bookings.map((booking) => renderBookingCard(booking, fallbackImageUrl)).join("");

    for (const image of list.querySelectorAll("[data-booking-image]")) {
      image.addEventListener("error", () => {
        if (image.src !== fallbackImageUrl) {
          image.src = fallbackImageUrl;
        }
      }, { once: true });
    }
  }

  function loadBookings() {
    loading.hidden = false;
    empty.hidden = true;
    list.hidden = true;
    setError("");
    state.mode = "demo";
    state.bookings = createDemoBookings();
    setNotice("Showing frontend-only sample rentals. These records are not connected to a server or real customer account.");
    render();
  }

  function findBooking(bookingId) {
    return state.bookings.find((booking) => booking.id === bookingId);
  }

  function showBookingDetails(booking) {
    const duration = getRentalDays(booking.pickupDate, booking.returnDate);
    detailsBody.innerHTML = `
      <dl class="booking-dialog__details">
        <div><dt>Rental ID</dt><dd>${escapeHTML(booking.id)}</dd></div>
        <div><dt>Vehicle</dt><dd>${escapeHTML(booking.vehicleName)} — ${escapeHTML(booking.brand)} ${escapeHTML(booking.model)}</dd></div>
        <div><dt>Category</dt><dd>${escapeHTML(booking.categoryLabel)}</dd></div>
        <div><dt>Pickup</dt><dd>${formatDate(booking.pickupDate)}</dd></div>
        <div><dt>Return</dt><dd>${formatDate(booking.returnDate)}</dd></div>
        <div><dt>Duration</dt><dd>${duration} ${duration === 1 ? "day" : "days"}</dd></div>
        <div><dt>Total price</dt><dd>${formatPrice(booking.totalPrice)}</dd></div>
        <div><dt>Payment status</dt><dd>${escapeHTML(booking.paymentStatus)}</dd></div>
        <div><dt>Rental status</dt><dd>${escapeHTML(booking.status)}</dd></div>
      </dl>
    `;
    detailsDialog.showModal();
  }

  list.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const detailsButton = target?.closest("[data-view-booking]");
    if (detailsButton instanceof HTMLButtonElement) {
      const booking = findBooking(detailsButton.dataset.viewBooking);
      if (booking) {
        showBookingDetails(booking);
      }
      return;
    }

    const cancelButton = target?.closest("[data-cancel-booking]");
    if (cancelButton instanceof HTMLButtonElement && !cancelButton.disabled) {
      const booking = findBooking(cancelButton.dataset.cancelBooking);
      if (!booking || !canCancel(booking)) {
        return;
      }
      state.pendingCancelId = booking.id;
      cancelMessage.textContent = `Cancel rental ${booking.id} for ${booking.vehicleName}? This only changes the sample rental in this browser.`;
      cancelDialog.showModal();
      return;
    }

    const receiptButton = target?.closest("[data-download-receipt]");
    if (receiptButton instanceof HTMLButtonElement) {
      const booking = findBooking(receiptButton.dataset.downloadReceipt);
      if (booking) {
        downloadReceipt(booking, setError);
      }
    }
  });

  function downloadReceipt(booking, reportError) {
    const duration = getRentalDays(booking.pickupDate, booking.returnDate);
    const text = [
      "Ridewise Rental Summary",
      "This browser-generated summary is not a tax invoice.",
      "",
      `Rental ID: ${booking.id}`,
      `Vehicle: ${booking.vehicleName}`,
      `Brand and model: ${booking.brand} ${booking.model}`,
      `Category: ${booking.categoryLabel}`,
      `Pickup date: ${formatDate(booking.pickupDate)}`,
      `Return date: ${formatDate(booking.returnDate)}`,
      `Rental duration: ${duration} ${duration === 1 ? "day" : "days"}`,
      `Total price: ${formatPrice(booking.totalPrice)}`,
      `Payment status: ${booking.paymentStatus}`,
      `Rental status: ${booking.status}`,
    ].join("\r\n");

    try {
      const file = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ridewise-receipt-${booking.id.replace(/[^a-z0-9_-]/gi, "-")}.txt`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError("");
    } catch (downloadError) {
      reportError(`Receipt could not be downloaded: ${downloadError.message}`);
    }
  }

  for (const button of root.querySelectorAll("[data-close-booking-details]")) {
    button.addEventListener("click", () => detailsDialog.close());
  }
  for (const button of root.querySelectorAll("[data-close-cancel-dialog]")) {
    button.addEventListener("click", () => cancelDialog.close());
  }

  confirmCancel.addEventListener("click", () => {
    const booking = findBooking(state.pendingCancelId);
    if (!booking || !canCancel(booking)) {
      cancelDialog.close();
      return;
    }

    booking.status = "Cancelled";
    state.pendingCancelId = null;
    cancelDialog.close();
    setError("");
    setNotice("Demo rental cancelled in this browser only.");
    render();
  });

  for (const dialog of [detailsDialog, cancelDialog]) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        dialog.close();
      }
    });
  }

  loadBookings();
}
