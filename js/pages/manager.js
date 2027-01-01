import { createManagerDemoData } from "../data/manager-demo.js";
import { api, apiMediaUrl, getCurrentUser, getToken, logout } from "../services/api.js";
import { mapApiBooking, mapApiPayment, mapApiStaff, mapApiVehicle } from "../services/api-mappers.js";

const STORAGE_KEY = "ridewise-manager-dashboard-demo-v1";
const STAFF_DASHBOARD_STORAGE_KEY = "ridewise-staff-dashboard-demo-v1";
const LOCAL_STAFF_STORAGE_KEY = "ridewise-manager-local-staff-v1";
const PAGE_TITLES = {
  overview: "Overview",
  analytics: "Analytics & reports",
  vehicles: "Vehicle management",
  reservations: "Rental management",
  payments: "Payment management",
  staff: "Staff management",
  customers: "Customer management",
  policies: "Pricing & policies",
  profile: "Manager profile",
};
const RESERVATION_STATUSES = ["Pending", "Confirmed", "Active Rental", "Completed", "Rejected", "Cancelled"];
const MAX_VEHICLE_IMAGE_BYTES = 5 * 1024 * 1024;

function readImageDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not read the selected vehicle image."));
        return;
      }
      resolve(reader.result);
    }, { once: true });
    reader.addEventListener("error", () => reject(new Error("Could not read the selected vehicle image.")), { once: true });
    reader.readAsDataURL(file);
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function statusClass(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function formatDate(value) {
  if (!value) {
    return "—";
  }
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function localDate(offset = 0) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function initialRange(period) {
  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  if (period === "week") {
    from.setDate(today.getDate() - today.getDay());
  } else if (period === "year") {
    from.setMonth(0, 1);
  }
  return { from: dateKey(from), to: localDate() };
}

export function initializeManagerDashboard() {
  const root = document.querySelector("[data-manager-dashboard]");
  if (!root) {
    throw new Error("The manager dashboard root element is missing.");
  }
  const currentUser = getCurrentUser();
  if (
    !getToken()
    || !currentUser
    || !["manager", "owner", "admin"].includes(String(currentUser.role).toLowerCase())
  ) {
    logout();
    window.location.replace("../../pages/login.html");
    return;
  }

  const toast = root.querySelector("[data-manager-toast]");
  let toastTimeout;
  let state = {
    vehicles: [],
    reservations: [],
    payments: [],
    staff: [],
    policies: {},
    profile: {
      name: currentUser.fullName,
      email: currentUser.email,
      phone: "",
      photo: "",
    },
  };
  let handoverBookings = [];
  let liveSummary = null;
  let editingVehicleId = null;
  let showCompletedRentals = false;

  function showMessage(message, isError = false) {
    toast.textContent = message;
    toast.classList.toggle("manager-toast--success", !isError);
    toast.hidden = false;
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      toast.hidden = true;
    }, 5000);
  }

  function confirmVehicleRemoval(vehicleName) {
    const dialog = root.querySelector("[data-vehicle-delete-dialog]");
    if (!(dialog instanceof HTMLDialogElement)) {
      throw new Error("The vehicle removal dialog is missing.");
    }

    dialog.querySelector("[data-vehicle-delete-name]").textContent = vehicleName;
    dialog.returnValue = "";
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => {
        resolve(dialog.returnValue === "confirm");
      }, { once: true });
      dialog.showModal();
    });
  }

  function resetVehicleForm() {
    const form = root.querySelector("[data-manager-form='vehicle']");
    form.reset();
    form.elements.namedItem("ratePlanId").value = "";
    editingVehicleId = null;
    root.querySelector("[data-vehicle-form-title]").textContent = "Add vehicle";
    form.querySelector('button[type="submit"]').innerHTML =
      '<i class="fa-solid fa-plus" aria-hidden="true"></i> Add vehicle to fleet';
    form.elements.namedItem("image").required = true;
    root.querySelector("[data-vehicle-image-help]").textContent =
      "PNG, JPEG, or WebP · max 5 MB · required when adding a vehicle";
    root.querySelector("[data-manager-image-previews]").replaceChildren();
  }

  function openVehicleEditor(vehicle) {
    const ratePlan = vehicle.ratePlans[0] || {
      id: "",
      name: "Standard daily",
      pricePerDay: "",
      extraHourRate: 0,
      deposit: "",
      kmLimit24h: 200,
    };

    const form = root.querySelector("[data-manager-form='vehicle']");
    form.reset();
    editingVehicleId = vehicle.id;
    form.elements.namedItem("ratePlanId").value = ratePlan.id;
    form.elements.namedItem("name").value = vehicle.name;
    form.elements.namedItem("plateNumber").value = vehicle.plateNumber;
    form.elements.namedItem("category").value = vehicle.category;
    form.elements.namedItem("year").value = vehicle.year ?? "";
    form.elements.namedItem("color").value = vehicle.color ?? "";
    form.elements.namedItem("ratePlanName").value = ratePlan.name;
    form.elements.namedItem("dailyPrice").value = ratePlan.pricePerDay;
    form.elements.namedItem("deposit").value = ratePlan.deposit;
    form.elements.namedItem("extraHourRate").value = ratePlan.extraHourRate;
    form.elements.namedItem("kmLimit24h").value = ratePlan.kmLimit24h;
    form.elements.namedItem("image").required = false;
    root.querySelector("[data-vehicle-form-title]").textContent = "Edit vehicle";
    form.querySelector('button[type="submit"]').innerHTML =
      '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Save vehicle changes';
    root.querySelector("[data-vehicle-image-help]").textContent =
      "Optional · choose a new PNG, JPEG, or WebP image (max 5 MB) to replace the current photo";

    const preview = root.querySelector("[data-manager-image-previews]");
    preview.replaceChildren();
    if (vehicle.photoPath) {
      const image = document.createElement("img");
      image.src = apiMediaUrl(vehicle.photoPath);
      image.alt = "Current vehicle photo";
      preview.append(image);
    }

    document.getElementById("vehicle-dialog").showModal();
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...state,
        reservations: [],
        payments: [],
        staff: [],
        profile: {},
      }));
      return true;
    } catch (error) {
      showMessage(`Could not save this demo change in this browser. ${error instanceof Error ? error.message : String(error)}`, true);
      return false;
    }
  }

  function readLocalStaff() {
    try {
      const raw = window.localStorage.getItem(LOCAL_STAFF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fall back to the built-in demo accounts.
    }
    return createManagerDemoData().staff;
  }

  function saveLocalStaff(staff) {
    window.localStorage.setItem(LOCAL_STAFF_STORAGE_KEY, JSON.stringify(staff));
  }

  function isApiConnectionError(error) {
    return error instanceof Error
      && (error.message.includes("Cannot connect to the backend")
        || error.message.includes("Failed to fetch"));
  }

  function parseHandoverBookings(raw) {
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.bookings)) {
      throw new Error("Saved staff rental data has an invalid format.");
    }
    return parsed.bookings;
  }

  function readHandoverBookings(onError) {
    try {
      return parseHandoverBookings(window.localStorage.getItem(STAFF_DASHBOARD_STORAGE_KEY));
    } catch (error) {
      onError(`Staff handover alerts could not be loaded. ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  function getPayments() {
    const payments = new Map(state.payments.map((payment) => [payment.id, payment]));
    for (const booking of handoverBookings) {
      const report = booking.paymentReport;
      if (report?.id && Number.isFinite(Number(report.totalAmountPaid)) && !payments.has(report.id)) {
        payments.set(report.id, {
          id: report.id,
          bookingId: booking.id,
          customer: report.customer || booking.customer,
          vehicleName: report.vehicleName || booking.vehicleName,
          type: "Return settlement",
          method: report.method || report.paymentMethod || "",
          amount: Number(report.totalAmountPaid),
          date: report.paymentDate,
          status: report.status,
          report,
        });
      } else if (
        !report
        && booking.returnRecordedAt
        && Number.isFinite(Number(booking.extraCharges))
        && Number(booking.extraCharges) > 0
      ) {
        const id = `PAY-RETURN-${booking.id}`;
        if (!payments.has(id)) {
          payments.set(id, {
            id,
            bookingId: booking.id,
            customer: booking.customer,
            vehicleName: booking.vehicleName,
            type: "Additional charge",
            method: "",
            amount: Number(booking.extraCharges),
            date: booking.actualReturnDate || booking.returnRecordedAt.slice(0, 10),
            status: "Pending",
          });
        }
      }
    }
    return [...payments.values()];
  }

  function countsTowardRevenue(payment) {
    return payment.status === "Paid";
  }

  function customerKey(customer) {
    const email = String(customer.email || "").trim().toLowerCase();
    if (email) {
      return `email:${email}`;
    }
    const phone = String(customer.phone || "").replace(/\D/g, "");
    if (phone) {
      return `phone:${phone}`;
    }
    return `name:${String(customer.name || "").trim().toLowerCase()}`;
  }

  function sameCustomer(first, second) {
    const firstEmail = String(first.email || "").trim().toLowerCase();
    const secondEmail = String(second.email || "").trim().toLowerCase();
    if (firstEmail && secondEmail) {
      return firstEmail === secondEmail;
    }
    const firstPhone = String(first.phone || "").replace(/\D/g, "");
    const secondPhone = String(second.phone || "").replace(/\D/g, "");
    if (firstPhone && secondPhone) {
      return firstPhone === secondPhone;
    }
    return !firstEmail && !secondEmail && !firstPhone && !secondPhone
      && String(first.name || "").trim().toLowerCase() === String(second.name || "").trim().toLowerCase();
  }

  function getCustomerBookings(customer) {
    const bookings = new Map(state.reservations.map((booking) => [booking.id, booking]));
    for (const booking of handoverBookings.filter((item) => item.pickupRecordedAt || item.paymentReport)) {
      if (!bookings.has(booking.id)) {
        bookings.set(booking.id, booking);
      }
    }
    return [...bookings.values()].filter((booking) => sameCustomer(booking.customer, customer));
  }

  function getCustomerPayments(customer) {
    return getPayments().filter((payment) => sameCustomer(payment.customer, customer));
  }

  function getRange() {
    const period = root.querySelector("[data-manager-period]").value;
    if (period === "custom") {
      return {
        from: root.querySelector('[name="fromDate"]').value,
        to: root.querySelector('[name="toDate"]').value,
      };
    }
    return initialRange(period);
  }

  function renderOverview() {
    const { from, to } = getRange();
    const inRange = (date) => date >= from && date <= to;
    const bookings = state.reservations.filter((reservation) => inRange(reservation.startDate));
    const statusCount = (counts, status) =>
      Object.entries(counts || {}).reduce(
        (total, [key, count]) => total + (key.toLowerCase() === status ? Number(count) : 0),
        0,
      );
    const stats = {
      totalRevenue: liveSummary ? `$${Number(liveSummary.payments.netCollected).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—",
      monthlyRevenue: liveSummary ? `$${Number(liveSummary.payments.monthlyNetCollected).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—",
      totalBookings: liveSummary ? bookings.length : "—",
      totalVehicles: liveSummary ? Number(liveSummary.vehicles.total) : "—",
      availableVehicles: liveSummary ? statusCount(liveSummary.vehicles.byStatus, "available") : "—",
      rentedVehicles: liveSummary ? statusCount(liveSummary.vehicles.byStatus, "rented") : "—",
      totalCustomers: liveSummary ? Number(liveSummary.customers.total) : "—",
      pendingReservations: liveSummary ? statusCount(liveSummary.bookings.byStatus, "pending") : "—",
    };
    for (const [name, value] of Object.entries(stats)) {
      root.querySelector(`[data-manager-stat="${name}"]`).textContent = String(value);
    }

    const firstName = state.profile.name.trim().split(/\s+/)[0] || "Manager";
    root.querySelector("[data-manager-welcome]").textContent = `Good day, ${firstName}`;
    root.querySelector("[data-manager-range-label]").textContent = liveSummary
      ? `${formatDate(from)} – ${formatDate(to)} · Live database records`
      : "Waiting for live database summary…";
    const subtitles = root.querySelectorAll("[data-manager-stat-caption]");
    subtitles.forEach((caption) => {
      caption.textContent = caption.dataset.managerStatCaption === "fixed"
        ? "Live database fleet"
        : caption.dataset.managerStatCaption === "all-time"
          ? "All-time paid transactions"
          : periodCaption(root.querySelector("[data-manager-period]").value);
    });
  }

  function renderHandoverAlerts() {
    const activeBookings = state.reservations.filter((booking) => booking.status === "Active Rental");
    const completedBookings = state.reservations.filter((booking) => booking.status === "Completed");
    if (completedBookings.length === 0) {
      showCompletedRentals = false;
    }
    const bookings = showCompletedRentals
      ? [...activeBookings, ...completedBookings]
      : activeBookings;
    const container = root.querySelector("[data-handover-alerts]");
    const toggle = root.querySelector("[data-toggle-completed-rentals]");
    toggle.hidden = completedBookings.length === 0;
    toggle.textContent = showCompletedRentals ? "Hide completed rentals" : "Show completed rentals";
    toggle.setAttribute("aria-expanded", String(showCompletedRentals));
    root.querySelector("[data-handover-title]").textContent =
      showCompletedRentals ? "Active & completed rentals" : "Active rentals";
    root.querySelector("[data-handover-alert-count]").textContent = showCompletedRentals
      ? `${activeBookings.length} active · ${completedBookings.length} completed rental${completedBookings.length === 1 ? "" : "s"}`
      : `${activeBookings.length} active rental${activeBookings.length === 1 ? "" : "s"}${completedBookings.length ? ` · ${completedBookings.length} completed hidden` : ""}`;
    container.innerHTML = bookings.length
      ? bookings.map((booking) => `
        <article class="manager-handover-alert">
          <div><strong>${escapeHTML(booking.status)} · ${escapeHTML(booking.id)}</strong><small>${escapeHTML(booking.customer.name)} · ${escapeHTML(booking.vehicleName)}</small></div>
          <dl>
            <div><dt>Phone</dt><dd>${escapeHTML(booking.customer.phone || "Not recorded")}</dd></div>
            <div><dt>Vehicle type</dt><dd>${escapeHTML(booking.categoryLabel)}</dd></div>
            <div><dt>Plate number</dt><dd>${escapeHTML(booking.pickupLocation)}</dd></div>
            <div><dt>Scheduled pickup</dt><dd>${escapeHTML(formatDate(booking.startDate))}</dd></div>
            <div><dt>Scheduled return</dt><dd>${escapeHTML(formatDate(booking.returnDate))}</dd></div>
            <div><dt>Quoted total</dt><dd>$${Number(booking.amount).toFixed(2)}</dd></div>
          </dl>
        </article>`).join("")
      : completedBookings.length && !showCompletedRentals
        ? '<div class="manager-handover-empty">There are no active rentals. Select “Show completed rentals” to view past rentals.</div>'
        : '<div class="manager-handover-empty">There are no active or completed rentals to display.</div>';
  }

  function exportHandoverCsv() {
    const bookings = handoverBookings.filter((booking) => booking.pickupRecordedAt);
    if (!bookings.length) {
      showMessage("There are no staff pickup records to export yet.", true);
      return;
    }
    const headers = [
      "Rental ID", "Full name", "Phone", "Identity card number", "Vehicle type", "Vehicle",
      "Scheduled pickup date", "Scheduled return date", "Pickup recorded at", "Return recorded at",
      "Actual return date", "Pickup condition", "Return condition", "Rental price (USD)",
      "Deposit amount (USD)", "Additional charges (USD)", "Total amount paid (USD)",
      "Payment status", "Payment date", "Completed by", "Return photo names", "Return notes",
    ];
    const csvValue = (value) => {
      const text = String(value ?? "");
      const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const rows = bookings.map((booking) => [
      booking.id,
      booking.customer?.name,
      booking.customer?.phone,
      booking.customer?.identityCardNumber,
      booking.handoverVehicleType || booking.categoryLabel,
      booking.vehicleName,
      booking.startDate,
      booking.returnDate,
      booking.pickupRecordedAt,
      booking.returnRecordedAt,
      booking.actualReturnDate,
      booking.pickupCondition,
      booking.returnCondition,
      booking.paymentReport?.rentalPrice,
      booking.paymentReport?.depositAmount,
      booking.paymentReport?.additionalCharges ?? booking.extraCharges,
      booking.paymentReport?.totalAmountPaid,
      booking.paymentReport?.status,
      booking.paymentReport?.paymentDate,
      booking.paymentReport?.staffName,
      booking.returnPhotoNames?.join("; "),
      booking.returnDamageDescription,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvValue).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ridewise-rental-handover-demo.csv";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage("Demo handover CSV exported. Import the file into Google Sheets; it was not uploaded automatically.");
  }

  function periodCaption(period) {
    return period === "week" ? "Selected week · live rentals" : period === "year" ? "Selected year · live rentals" : period === "custom" ? "Selected dates · live rentals" : "This month · live rentals";
  }

  function renderAnalytics() {
    const months = [];
    const now = new Date();
    const payments = getPayments();
    for (let offset = 5; offset >= 0; offset -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const amount = payments
        .filter((payment) => countsTowardRevenue(payment) && payment.date.startsWith(key))
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      months.push({ key, label: date.toLocaleDateString(undefined, { month: "short" }), amount });
    }
    const maxAmount = Math.max(1, ...months.map((month) => month.amount));
    for (const chartName of ["daily", "monthly"]) {
      const chart = root.querySelector(`[data-chart="${chartName}"]`);
      chart.innerHTML = `
        <div class="manager-chart-bars" aria-label="Revenue by month">
          ${months.map((month) => `<div class="manager-chart-bar"><span>$${month.amount}</span><i style="height:${Math.max(6, month.amount / maxAmount * 100)}%"></i><small>${escapeHTML(month.label)}</small></div>`).join("")}
        </div>
        <strong>$${months.reduce((sum, month) => sum + month.amount, 0).toLocaleString()} recorded revenue</strong>
        <span>Paid transactions only; refunds are listed separately.</span>`;
    }
    const countByStatus = RESERVATION_STATUSES
      .map((status) => ({ status, count: state.reservations.filter((reservation) => reservation.status === status).length }))
      .filter((item) => item.count);
    root.querySelector('[data-chart="bookings"]').innerHTML = `
      <div class="manager-chart-breakdown">${countByStatus.map((item) => `<span><i class="manager-status manager-status--${statusClass(item.status)}">${escapeHTML(item.status)}</i><strong>${item.count}</strong></span>`).join("")}</div>
      <strong>${state.reservations.length} live rentals</strong><span>Counts update when rental status changes.</span>`;
    const categories = new Map();
    for (const reservation of state.reservations.filter((item) => item.status === "Completed")) {
      categories.set(reservation.category, (categories.get(reservation.category) || 0) + 1);
    }
    root.querySelector('[data-chart="categories"]').innerHTML = `
      <div class="manager-chart-breakdown">${[...categories].map(([category, count]) => `<span><i>${escapeHTML(category.replaceAll("-", " "))}</i><strong>${count}</strong></span>`).join("") || "<span>No completed rentals yet.</span>"}</div>
      <strong>Completed rentals</strong><span>Category totals are calculated from live rental records.</span>`;

    const popular = new Map();
    for (const reservation of state.reservations.filter((item) => item.status === "Completed")) {
      popular.set(reservation.vehicleId, (popular.get(reservation.vehicleId) || 0) + 1);
    }
    for (const category of ["motorcycle", "bicycle"]) {
      const top = [...popular.entries()]
        .filter(([vehicleId]) => state.reservations.find((item) => item.vehicleId === vehicleId)?.category.includes(category))
        .sort((first, second) => second[1] - first[1])[0];
      const container = root.querySelector(`[data-popular="${category}"]`);
      const vehicle = top && state.reservations.find((item) => item.vehicleId === top[0]);
      container.textContent = vehicle ? `${vehicle.vehicleName} · ${top[1]} completed rental${top[1] === 1 ? "" : "s"}` : "No completed rentals yet.";
    }
  }

  function renderVehicles() {
    const query = root.querySelector('[data-manager-search="vehicles"]').value.trim().toLowerCase();
    const category = root.querySelector('[data-manager-filter="vehicle-category"]').value;
    const status = root.querySelector('[data-manager-filter="vehicle-status"]').value;
    const vehicles = state.vehicles.filter((vehicle) =>
      `${vehicle.name} ${vehicle.plateNumber}`.toLowerCase().includes(query)
      && (!category || vehicle.category === category)
      && (!status || vehicle.status === status),
    );
    root.querySelector('[data-manager-empty="vehicles"]').hidden = vehicles.length > 0;
    root.querySelector('[data-manager-table="vehicles"]').innerHTML = vehicles.map((vehicle) => {
      const ratePlan = vehicle.ratePlans[0];
      const image = vehicle.photoPath
        ? apiMediaUrl(vehicle.photoPath)
        : "../../images/vehicle-placeholder.svg";
      return `
        <tr>
          <td><span class="manager-vehicle-cell"><img src="${escapeHTML(image)}" alt="" loading="lazy"><span><strong>${escapeHTML(vehicle.name)}</strong><small class="manager-table__secondary">${escapeHTML(vehicle.plateNumber)}</small></span></span></td>
          <td>${escapeHTML(vehicle.categoryLabel)}</td>
          <td>${ratePlan ? `$${ratePlan.pricePerDay.toFixed(2)}` : "—"}</td>
          <td>${ratePlan ? `$${ratePlan.deposit.toFixed(2)}` : "—"}</td>
          <td><span class="manager-status manager-status--${statusClass(vehicle.status)}">${escapeHTML(vehicle.status)}</span></td>
          <td><div class="manager-row-control"><button class="manager-small-button" type="button" data-edit-vehicle="${escapeHTML(vehicle.id)}">Edit</button><button class="manager-small-button manager-small-button--danger" type="button" data-delete-vehicle="${escapeHTML(vehicle.id)}">Delete</button></div></td>
        </tr>`;
    }).join("");
  }

  function renderReservations() {
    const query = root.querySelector('[data-manager-search="reservations"]').value.trim().toLowerCase();
    const status = root.querySelector('[data-manager-filter="reservation-status"]').value;
    const sort = root.querySelector('[data-manager-filter="reservation-sort"]').value;
    const records = state.reservations.filter((item) =>
      `${item.id} ${item.customer.name} ${item.customer.email} ${item.vehicleName}`.toLowerCase().includes(query)
      && (!status || item.status === status),
    ).sort((left, right) => {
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
    root.querySelector('[data-manager-empty="reservations"]').hidden = records.length > 0;
    root.querySelector('[data-manager-table="reservations"]').innerHTML = records.map((item) => {
      const next = item.status === "Pending" ? "Confirm" : item.status === "Confirmed" ? "Start rental" : item.status === "Active Rental" ? "Complete" : "";
      return `<tr>
        <td><strong>${escapeHTML(item.id)}</strong></td>
        <td>${escapeHTML(item.customer.name)}<small class="manager-table__secondary">${escapeHTML(item.customer.email)}</small></td>
        <td>${escapeHTML(item.vehicleName)}</td>
        <td>${formatDate(item.startDate)} – ${formatDate(item.returnDate)}</td>
        <td><span class="manager-status manager-status--${statusClass(item.status)}">${escapeHTML(item.status)}</span></td>
        <td>${next ? `<button class="manager-small-button" type="button" data-reservation-action="${escapeHTML(item.id)}">${next}</button>` : "—"}</td>
      </tr>`;
    }).join("");
  }

  function renderPayments() {
    const query = root.querySelector('[data-manager-search="payments"]').value.trim().toLowerCase();
    const method = root.querySelector('[data-manager-filter="payment-method"]').value;
    const status = root.querySelector('[data-manager-filter="payment-status"]').value;
    const payments = getPayments().filter((payment) =>
      `${payment.id} ${payment.bookingId} ${payment.customer.name} ${payment.customer.email} ${payment.vehicleName || ""} ${payment.report?.staffName || ""}`.toLowerCase().includes(query)
      && (!method || payment.method === method)
      && (!status || payment.status === status),
    );
    root.querySelector('[data-manager-empty="payments"]').hidden = payments.length > 0;
    root.querySelector('[data-manager-table="payments"]').innerHTML = payments.map((payment) => `
      <tr><td><strong>${escapeHTML(payment.id)}</strong></td><td>${escapeHTML(payment.bookingId)}</td>
        <td>${escapeHTML(payment.customer.name)}<small class="manager-table__secondary">${escapeHTML(payment.customer.email || payment.customer.phone || "")}</small></td>
        <td>${escapeHTML(payment.type)}</td><td>${escapeHTML(payment.method || "—")}</td>
        <td>$${Number(payment.amount).toFixed(2)}</td><td>${formatDate(payment.date)}</td>
        <td><span class="manager-status manager-status--${statusClass(payment.status)}">${escapeHTML(payment.status)}</span></td>
        <td>${payment.status === "Paid" ? `<button class="manager-small-button" type="button" data-void-payment="${escapeHTML(payment.id)}">Void</button>` : "—"}</td></tr>`).join("");
  }

  async function refreshLiveData() {
    try {
      const [bookingResult, paymentResult, summaryResult, staffResult, vehicleResult] = await Promise.all([
        api.bookings(),
        api.payments(),
        api.managerSummary(),
        api.staff(),
        api.vehicles(),
      ]);
      if (
        !Array.isArray(bookingResult.bookings)
        || !Array.isArray(paymentResult.payments)
        || !summaryResult.summary
        || !Array.isArray(staffResult.staff)
        || !Array.isArray(vehicleResult.vehicles)
      ) {
        throw new Error("The backend returned an invalid manager dashboard response.");
      }
      state.reservations = bookingResult.bookings.map(mapApiBooking);
      state.payments = paymentResult.payments.map(mapApiPayment);
      state.staff = staffResult.staff.map(mapApiStaff);
      state.vehicles = vehicleResult.vehicles.map(mapApiVehicle);
      liveSummary = summaryResult.summary;
      renderAll();
      const statusBadge = root.querySelector("[data-manager-api-status]");
      statusBadge.className = "manager-api-badge manager-api-badge--live";
      statusBadge.innerHTML = "<span></span> Live API";
      root.querySelector("[data-manager-api-alert]").innerHTML =
        '<i class="fa-solid fa-circle-check" aria-hidden="true"></i><span><strong>Live backend connected.</strong> Rentals, payments, staff accounts, and overview totals are loaded from the system database.</span>';
    } catch (error) {
      state.reservations = [];
      state.payments = [];
      state.staff = readLocalStaff();
      state.vehicles = [];
      liveSummary = null;
      renderAll();
      showMessage(error instanceof Error ? error.message : "Live manager data could not be loaded.", true);
      const statusBadge = root.querySelector("[data-manager-api-status]");
      statusBadge.className = "manager-api-badge manager-api-badge--error";
      statusBadge.innerHTML = "<span></span> API unavailable";
      root.querySelector("[data-manager-api-alert]").innerHTML =
        '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span><strong>Backend data unavailable.</strong> Check the API connection and try refreshing.</span>';
    }
  }

  function renderStaff() {
    const query = root.querySelector('[data-manager-search="staff"]').value.trim().toLowerCase();
    const role = root.querySelector('[data-manager-filter="staff-role"]').value;
    const status = root.querySelector('[data-manager-filter="staff-status"]').value;
    const staff = state.staff.filter((member) =>
      `${member.name} ${member.email}`.toLowerCase().includes(query)
      && (!role || member.role === role)
      && (!status || member.status === status),
    );
    root.querySelector('[data-manager-empty="staff"]').hidden = staff.length > 0;
    root.querySelector('[data-manager-table="staff"]').innerHTML = staff.map((member) => `
      <tr><td><strong>${escapeHTML(member.name)}</strong><small class="manager-table__secondary">${escapeHTML(member.id)}</small></td>
        <td>${escapeHTML(member.email)}<small class="manager-table__secondary">${escapeHTML(member.phone || "—")}</small></td>
        <td>${escapeHTML(member.role)}</td>
        <td><span class="manager-status manager-status--${statusClass(member.status)}">${escapeHTML(member.status)}</span></td>
        <td>${member.role === "Staff" ? `<button class="manager-small-button" type="button" data-toggle-staff="${escapeHTML(member.id)}">${member.status === "Active" ? "Deactivate" : "Activate"}</button>` : "—"}</td></tr>`).join("");
  }

  function listCustomers() {
    const customers = [];
    const addCustomer = (customer) => {
      const match = customers.find((item) => sameCustomer(item, customer));
      if (match) {
        match.email = customer.email || match.email || "";
        match.phone = customer.phone || match.phone || "";
        match.name = customer.name || match.name || "Customer name not recorded";
        return;
      }
      customers.push({
        ...customer,
        key: customerKey(customer),
      });
    };
    for (const reservation of state.reservations) {
      addCustomer(reservation.customer);
    }
    for (const booking of handoverBookings.filter((item) => item.pickupRecordedAt || item.paymentReport)) {
      if (booking.customer && typeof booking.customer === "object") {
        addCustomer(booking.customer);
      }
    }
    return customers;
  }

  function renderCustomers() {
    const query = root.querySelector('[data-manager-search="customers"]').value.trim().toLowerCase();
    const customers = listCustomers().filter((customer) => `${customer.name} ${customer.email} ${customer.phone}`.toLowerCase().includes(query));
    root.querySelector('[data-manager-empty="customers"]').hidden = customers.length > 0;
    root.querySelector('[data-manager-table="customers"]').innerHTML = customers.map((customer) => {
      const bookings = getCustomerBookings(customer);
      const payments = getCustomerPayments(customer).filter((payment) => payment.status === "Paid");
      return `<tr><td><strong>${escapeHTML(customer.name)}</strong></td>
        <td>${escapeHTML(customer.email || customer.phone || "Contact not recorded")}${customer.email && customer.phone ? `<small class="manager-table__secondary">${escapeHTML(customer.phone)}</small>` : ""}</td>
        <td>${bookings.length} rental${bookings.length === 1 ? "" : "s"}</td><td>${payments.length} payment${payments.length === 1 ? "" : "s"}</td>
        <td><button class="manager-small-button" type="button" data-customer-details="${escapeHTML(customer.key)}">View history</button></td></tr>`;
    }).join("");
  }

  function showCustomerHistory(key) {
    const customer = listCustomers().find((item) => item.key === key);
    if (!customer) {
      showMessage("That customer is no longer available.", true);
      return;
    }

    const bookings = getCustomerBookings(customer);
    const payments = getCustomerPayments(customer);
    const totalAmountPaid = payments
      .filter((payment) => payment.status === "Paid")
      .reduce((total, payment) => total + Number(payment.amount || 0), 0);
    root.querySelector("[data-customer-history-name]").textContent = customer.name;
    root.querySelector("[data-customer-history-details]").innerHTML = `
      <p class="manager-customer-history__contact">${escapeHTML(customer.email || "Email not recorded")} · ${escapeHTML(customer.phone || "Phone not recorded")}</p>
      <section class="manager-customer-history__section" aria-labelledby="customer-bookings-title">
        <h3 id="customer-bookings-title">Rentals <span>${bookings.length}</span></h3>
        ${bookings.length ? `<div class="manager-customer-history__list">${bookings.map((booking) => `
          <article class="manager-customer-history__item">
            <div><strong>${escapeHTML(booking.id)} · ${escapeHTML(booking.vehicleName)}</strong><span>${escapeHTML(formatDate(booking.startDate))} – ${escapeHTML(formatDate(booking.returnDate))}</span>${booking.returnRecordedAt ? `<span>Returned ${escapeHTML(formatDate(booking.actualReturnDate))} · ${escapeHTML(booking.returnCondition || "Condition not recorded")} · $${Number(booking.extraCharges || 0).toFixed(2)} additional charges</span>` : ""}</div>
            <span class="manager-status manager-status--${statusClass(booking.status)}">${escapeHTML(booking.status)}</span>
          </article>`).join("")}</div>` : '<p class="manager-customer-history__empty">No rentals found.</p>'}
      </section>
      <section class="manager-customer-history__section" aria-labelledby="customer-payments-title">
        <h3 id="customer-payments-title">Payment records <span>${payments.length}</span></h3>
        ${payments.length ? `<div class="manager-table-wrap manager-customer-history__table-wrap"><table class="manager-table manager-customer-history__table">
          <thead><tr><th>Customer</th><th>Vehicle</th><th>Rental ID</th><th>Payment date</th><th>Rental price</th><th>Deposit</th><th>Additional charges</th><th>Total amount paid</th><th>Status</th><th>Submitted by</th></tr></thead>
          <tbody>${payments.map((payment) => {
            const report = payment.report;
            const reservation = state.reservations.find((item) => item.id === payment.bookingId);
            const paidAmount = payment.status === "Paid" ? Number(payment.amount || 0) : 0;
            return `<tr>
              <td>${escapeHTML(payment.customer?.name || customer.name)}</td>
              <td>${escapeHTML(report?.vehicleName || payment.vehicleName || reservation?.vehicleName || "—")}</td>
              <td>${escapeHTML(payment.bookingId || "—")}</td>
              <td>${formatDate(report?.paymentDate || payment.date)}</td>
              <td>${report ? `$${Number(report.rentalPrice).toFixed(2)}` : "—"}</td>
              <td>${report ? `$${Number(report.depositAmount).toFixed(2)}` : "—"}</td>
              <td>${report ? `$${Number(report.additionalCharges).toFixed(2)}` : payment.type === "Additional charge" ? `$${Number(payment.amount).toFixed(2)}` : "—"}</td>
              <td>$${paidAmount.toFixed(2)}</td>
              <td><span class="manager-status manager-status--${statusClass(payment.status)}">${escapeHTML(payment.status)}</span></td>
              <td>${escapeHTML(report?.staffName || "—")}</td>
            </tr>`;
          }).join("")}</tbody>
        </table></div>` : '<p class="manager-customer-history__empty">No payments found.</p>'}
        <div class="manager-customer-history__total"><span>Total amount paid</span><strong>$${totalAmountPaid.toFixed(2)}</strong></div>
      </section>
    `;
    root.querySelector("[data-customer-history-dialog]").showModal();
  }

  function renderProfile() {
    const form = root.querySelector("[data-manager-profile-form]");
    for (const key of ["name", "email", "phone"]) {
      form.elements.namedItem(key).value = state.profile[key];
    }
    root.querySelector("[data-manager-name]").textContent = state.profile.name;
    root.querySelector("[data-manager-profile-preview-name]").textContent = state.profile.name;
    root.querySelector("[data-manager-avatar]").textContent = state.profile.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "M";
    const avatar = root.querySelector("[data-manager-avatar]");
    avatar.replaceChildren();
    if (state.profile.photo) {
      const image = document.createElement("img");
      image.src = state.profile.photo;
      image.alt = `${state.profile.name} profile`;
      avatar.append(image);
    } else {
      avatar.textContent = state.profile.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "M";
    }
    root.querySelector("[data-manager-profile-email]").textContent = state.profile.email;
  }

  function renderPolicies() {
    const form = root.querySelector("[data-manager-form='policies']");
    for (const [name, value] of Object.entries(state.policies)) {
      form.elements.namedItem(name).value = value;
    }
  }

  function renderAll() {
    renderOverview();
    renderAnalytics();
    renderVehicles();
    renderReservations();
    renderPayments();
    renderStaff();
    renderCustomers();
    renderProfile();
    renderPolicies();
    renderHandoverAlerts();
  }

  const sidebar = root.querySelector(".manager-sidebar");
  const toggle = root.querySelector("[data-manager-menu-toggle]");
  const scrim = root.querySelector("[data-manager-scrim]");
  const closeSidebar = () => {
    sidebar.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open manager navigation");
    scrim.hidden = true;
  };
  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!expanded));
    toggle.setAttribute("aria-label", expanded ? "Open manager navigation" : "Close manager navigation");
    sidebar.classList.toggle("is-open", !expanded);
    scrim.hidden = expanded;
  });
  scrim.addEventListener("click", closeSidebar);

  function setActiveSection(sectionId) {
    root.querySelector("[data-manager-page-title]").textContent = PAGE_TITLES[sectionId] || PAGE_TITLES.overview;
    for (const link of root.querySelectorAll("[data-manager-nav]")) {
      if (link.dataset.managerNav === sectionId) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    }
  }
  for (const link of root.querySelectorAll("[data-manager-nav]")) {
    link.addEventListener("click", () => {
      setActiveSection(link.dataset.managerNav);
      closeSidebar();
    });
  }
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      const visibleSection = entries.find((entry) => entry.isIntersecting);
      if (visibleSection) {
        setActiveSection(visibleSection.target.dataset.managerSection);
      }
    }, { rootMargin: "-20% 0px -68% 0px" });
    for (const section of root.querySelectorAll("[data-manager-section]")) {
      observer.observe(section);
    }
  }

  root.querySelector("[data-manager-profile-shortcut]").addEventListener("click", () => {
    root.querySelector("#profile").scrollIntoView({ behavior: "smooth" });
    window.location.hash = "profile";
  });
  root.querySelector("[data-export-handover]")?.addEventListener("click", exportHandoverCsv);
  root.querySelector("[data-manager-period]").addEventListener("change", (event) => {
    root.querySelector("[data-manager-date-range]").hidden = event.currentTarget.value !== "custom";
    renderOverview();
  });
  root.querySelector("[data-apply-date-range]").addEventListener("click", () => {
    const { from, to } = getRange();
    if (!from || !to || from > to) {
      showMessage("Choose a valid reporting date range before applying it.", true);
      return;
    }
    renderOverview();
    showMessage("Custom reporting dates applied to the live overview.");
  });

  root.querySelectorAll("[data-open-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById(button.dataset.openDialog);
      if (!(dialog instanceof HTMLDialogElement)) {
        throw new Error("The requested manager dialog is missing.");
      }
      if (dialog.id === "vehicle-dialog") {
        resetVehicleForm();
      }
      dialog.showModal();
    });
  });

  const vehicleDeleteDialog = root.querySelector("[data-vehicle-delete-dialog]");
  vehicleDeleteDialog.querySelector("[data-cancel-vehicle-delete]").addEventListener("click", () => {
    vehicleDeleteDialog.close("cancel");
  });
  vehicleDeleteDialog.querySelector("[data-confirm-vehicle-delete]").addEventListener("click", () => {
    vehicleDeleteDialog.close("confirm");
  });

  for (const input of root.querySelectorAll("[data-manager-search], [data-manager-filter]")) {
    input.addEventListener(input.matches("[type='search']") ? "input" : "change", () => {
      const section = input.dataset.managerSearch || input.dataset.managerFilter;
      if (section.startsWith("vehicle-") || section === "vehicles") {
        renderVehicles();
      } else if (section.startsWith("reservation-") || section === "reservations") {
        renderReservations();
      } else if (section.startsWith("payment-") || section === "payments") {
        renderPayments();
      } else if (section.startsWith("staff-") || section === "staff") {
        renderStaff();
      } else if (section === "customers") {
        renderCustomers();
      }
    });
  }

  root.querySelector('[data-manager-table="vehicles"]').addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-vehicle]");
    if (editButton) {
      const vehicleToEdit = state.vehicles.find((item) => item.id === editButton.dataset.editVehicle);
      if (!vehicleToEdit) {
        showMessage("That vehicle is no longer in the active fleet.", true);
        return;
      }
      openVehicleEditor(vehicleToEdit);
      return;
    }

    const button = event.target.closest("[data-delete-vehicle]");
    if (!button || button.disabled) {
      return;
    }

    const vehicle = state.vehicles.find((item) => item.id === button.dataset.deleteVehicle);
    if (!vehicle) {
      showMessage("That vehicle is no longer in the active fleet.", true);
      return;
    }
    if (!(await confirmVehicleRemoval(vehicle.name))) {
      return;
    }

    button.disabled = true;
    button.textContent = "Removing…";
    try {
      const result = await api.deleteVehicle(vehicle.id);
      await refreshLiveData();
      showMessage(result.message || `${vehicle.name} removed from the active fleet.`);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "The vehicle could not be removed.", true);
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "Delete";
      }
    }
  });

  root.querySelector('[data-manager-table="reservations"]').addEventListener("click", async (event) => {
    const button = event.target.closest("[data-reservation-action]");
    if (!button) {
      return;
    }
    const reservation = state.reservations.find((item) => item.id === button.dataset.reservationAction);
    if (!reservation) {
      showMessage("That rental is no longer available.", true);
      return;
    }
    const action = {
      Pending: { label: "Confirm", request: () => api.confirmBooking(reservation.id) },
      Confirmed: { label: "Start rental", request: () => api.pickupBooking(reservation.id) },
      "Active Rental": { label: "Complete", request: () => api.returnBooking(reservation.id, { note: "Return recorded by manager" }) },
    }[reservation.status];
    if (!action || !window.confirm(`${action.label} rental ${reservation.id}?`)) {
      return;
    }
    button.disabled = true;
    try {
      const result = await action.request();
      await refreshLiveData();
      showMessage(result.message || `Rental ${reservation.id} updated.`);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "The rental could not be updated.", true);
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector('[data-manager-table="payments"]').addEventListener("click", async (event) => {
    const button = event.target.closest("[data-void-payment]");
    if (!button) {
      return;
    }
    const reason = window.prompt("Enter the reason for voiding this payment:");
    if (!reason?.trim()) {
      return;
    }
    button.disabled = true;
    try {
      const result = await api.voidPayment(button.dataset.voidPayment, reason.trim());
      await refreshLiveData();
      showMessage(result.message || "Payment voided.");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "The payment could not be voided.", true);
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector('[data-manager-table="staff"]').addEventListener("click", async (event) => {
    const button = event.target.closest("[data-toggle-staff]");
    if (!button) {
      return;
    }
    const member = state.staff.find((item) => item.id === button.dataset.toggleStaff);
    if (!member) {
      showMessage("That staff account is no longer available.", true);
      return;
    }
    const isActive = member.status !== "Active";
    const nextStatus = isActive ? "Active" : "Inactive";
    if (!window.confirm(`${isActive ? "Activate" : "Deactivate"} ${member.name}'s staff account?`)) {
      return;
    }
    button.disabled = true;
    try {
      const result = await api.setStaffActive(member.id, isActive);
      await refreshLiveData();
      showMessage(result.message || `Staff account ${nextStatus.toLowerCase()}.`);
    } catch (error) {
      if (isApiConnectionError(error)) {
        const localStaff = readLocalStaff();
        const localMember = localStaff.find((item) => item.id === member.id);
        if (localMember) {
          localMember.status = nextStatus;
          saveLocalStaff(localStaff);
          state.staff = localStaff;
          renderStaff();
          showMessage(`Staff account ${nextStatus.toLowerCase()} in local demo mode.`);
        } else {
          showMessage("This account is not available in local demo mode.", true);
        }
      } else {
        showMessage(error instanceof Error ? error.message : "Could not update this staff account.", true);
      }
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector('[data-manager-table="customers"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-customer-details]");
    if (!button) {
      return;
    }
    showCustomerHistory(button.dataset.customerDetails);
  });

  for (const dialog of root.querySelectorAll("dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        dialog.close();
      }
    });
  }

  const vehicleForm = root.querySelector("[data-manager-form='vehicle']");
  const vehicleImageInput = vehicleForm.elements.namedItem("image");
  const vehicleImagePreview = root.querySelector("[data-manager-image-previews]");
  vehicleImageInput.addEventListener("change", async () => {
    const file = vehicleImageInput.files?.[0];
    if (!file) {
      if (!editingVehicleId) {
        vehicleImagePreview.replaceChildren();
      }
      return;
    }
    if (!file.type.startsWith("image/") || file.size > MAX_VEHICLE_IMAGE_BYTES) {
      vehicleImageInput.value = "";
      showMessage("Choose a PNG, JPEG, or WebP image no larger than 5 MB.", true);
      return;
    }
    try {
      const image = document.createElement("img");
      image.src = await readImageDataUrl(file);
      image.alt = "Vehicle image preview";
      vehicleImagePreview.replaceChildren(image);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Could not preview the vehicle image.", true);
    }
  });

  vehicleForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    const file = vehicleImageInput.files?.[0];
    if (
      (!editingVehicleId && !file) ||
      (file && (file.size > MAX_VEHICLE_IMAGE_BYTES || !["image/png", "image/jpeg", "image/webp"].includes(file.type)))
    ) {
      showMessage("Choose a PNG, JPEG, or WebP image no larger than 5 MB.", true);
      return;
    }

    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const isEditing = Boolean(editingVehicleId);
      const vehicleId = editingVehicleId;
      const vehicleData = {
        name: String(data.get("name")).trim(),
        plateNumber: String(data.get("plateNumber")).trim(),
        category: String(data.get("category")),
        year: String(data.get("year")).trim() || null,
        color: String(data.get("color")).trim(),
        ratePlanId: String(data.get("ratePlanId")).trim() || null,
        ratePlanName: String(data.get("ratePlanName")).trim(),
        pricePerDay: Number(data.get("dailyPrice")),
        extraHourRate: Number(data.get("extraHourRate")),
        deposit: Number(data.get("deposit")),
        kmLimit24h: Number(data.get("kmLimit24h")),
      };
      if (file) {
        vehicleData.photoDataUrl = await readImageDataUrl(file);
      }
      const result = isEditing
        ? await api.updateVehicle(vehicleId, vehicleData)
        : await api.createVehicle(vehicleData);
      await refreshLiveData();
      resetVehicleForm();
      document.getElementById("vehicle-dialog").close();
      showMessage(result.message || (isEditing
        ? "Vehicle information updated."
        : "Vehicle added to the fleet."));
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Vehicle could not be added.", true);
    } finally {
      submit.disabled = false;
    }
  });

  root.querySelector("[data-manager-form='staff']").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    const email = String(data.get("email")).trim().toLowerCase();
    const password = String(data.get("password"));
    const confirmPassword = String(data.get("confirmPassword"));
    if (password !== confirmPassword) {
      form.elements.namedItem("confirmPassword").setCustomValidity("The passwords do not match.");
      form.reportValidity();
      form.elements.namedItem("confirmPassword").setCustomValidity("");
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await api.createStaff({
        full_name: String(data.get("name")).trim(),
        email,
        phone: String(data.get("phone")).trim(),
        password,
        role: "staff",
      });
      await refreshLiveData();
      form.reset();
      document.getElementById("staff-dialog").close();
      showMessage(result.message || "Staff account created. Share the initial password securely.");
    } catch (error) {
      if (isApiConnectionError(error)) {
        const localStaff = readLocalStaff();
        const email = String(data.get("email")).trim().toLowerCase();
        if (localStaff.some((member) => member.email.toLowerCase() === email)) {
          showMessage("An account with that email already exists in local demo mode.", true);
        } else {
          localStaff.push({
            id: `LOCAL-ST-${Date.now()}`,
            name: String(data.get("name")).trim(),
            email,
            phone: String(data.get("phone")).trim(),
            role: "Staff",
            status: "Active",
            activity: "Just now",
          });
          saveLocalStaff(localStaff);
          state.staff = localStaff;
          renderStaff();
          form.reset();
          document.getElementById("staff-dialog").close();
          showMessage("Staff account created in local demo mode.");
        }
      } else {
        showMessage(error instanceof Error ? error.message : String(error), true);
      }
    } finally {
      submit.disabled = false;
    }
  });

  root.querySelector("[data-manager-form='policies']").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    state.policies = Object.fromEntries(data.entries());
    if (saveState()) {
      renderPolicies();
      showMessage("Demo pricing and rental policies saved in this browser.");
    }
  });

  const profileImageInput = root.querySelector("[data-manager-profile-image]");
  profileImageInput.addEventListener("change", () => {
    const file = profileImageInput.files[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024) {
      profileImageInput.value = "";
      showMessage("Choose an image file smaller than 2 MB.", true);
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        showMessage("Could not preview the selected profile image.", true);
        return;
      }
      const image = new Image();
      image.addEventListener("load", () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 512 / Math.max(image.width, image.height));
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        if (!context) {
          showMessage("Could not prepare the selected profile image.", true);
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const preview = root.querySelector("[data-manager-profile-preview]");
        preview.src = canvas.toDataURL("image/jpeg", 0.82);
        preview.hidden = false;
      });
      image.addEventListener("error", () => showMessage("Could not read the selected profile image.", true), { once: true });
      image.src = reader.result;
    });
    reader.addEventListener("error", () => showMessage("Could not read the selected profile image.", true), { once: true });
    reader.readAsDataURL(file);
  });

  root.querySelector("[data-manager-profile-form]").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    const preview = root.querySelector("[data-manager-profile-preview]");
    state.profile = {
      ...state.profile,
      name: String(data.get("name")).trim(),
      email: String(data.get("email")).trim(),
      phone: String(data.get("phone")).trim(),
      photo: preview.hidden ? state.profile.photo : preview.src,
    };
    if (saveState()) {
      renderAll();
      showMessage("Manager profile saved in this browser.");
    }
  });

  root.querySelector("[data-manager-remove-photo]").addEventListener("click", () => {
    state.profile.photo = "";
    root.querySelector("[data-manager-profile-preview]").hidden = true;
    root.querySelector("[data-manager-profile-image]").value = "";
    if (saveState()) {
      renderAll();
      showMessage("Profile photo removed from the local demo.");
    }
  });

  root.querySelector("[data-toggle-completed-rentals]").addEventListener("click", () => {
    showCompletedRentals = !showCompletedRentals;
    renderHandoverAlerts();
  });

  for (const button of root.querySelectorAll("[data-manager-action]")) {
    button.addEventListener("click", async () => {
      const action = button.dataset.managerAction;
      if (["load-report", "load-reservations", "load-payments"].includes(action)) {
        await refreshLiveData();
        return;
      }
      if (action === "change-password") {
        showMessage("Password changes are not available from this screen.", true);
        return;
      }
      if (action === "reset-policies") {
        state.policies = createManagerDemoData().policies;
        if (saveState()) {
          renderPolicies();
          showMessage("Sample pricing and policy values restored.");
        }
        return;
      }
      renderAll();
      showMessage("Demo records refreshed from this browser's saved data.");
    });
  }

  root.querySelector("[data-manager-logout]").addEventListener("click", () => {
    if (window.confirm("Sign out of your manager account?")) {
      logout();
      window.location.href = "../../pages/login.html";
    }
  });

  root.querySelector("[data-manager-avatar]").addEventListener("click", () => {
    root.querySelector("#profile").scrollIntoView({ behavior: "smooth" });
  });

  const profilePreview = root.querySelector("[data-manager-profile-preview]");
  if (state.profile.photo) {
    profilePreview.src = state.profile.photo;
    profilePreview.hidden = false;
  }
  root.querySelector("[data-manager-api-alert]").innerHTML = '<i class="fa-solid fa-circle-info" aria-hidden="true"></i><span><strong>Connecting to the live backend…</strong> Rental records, payments, and summary totals load from the system database.</span>';
  root.querySelector("[data-manager-period]").dispatchEvent(new Event("change"));
  renderAll();
  refreshLiveData();
}
