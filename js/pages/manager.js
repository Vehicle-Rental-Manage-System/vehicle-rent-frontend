import { createManagerDemoData } from "../data/manager-demo.js";
import { createDemoPasswordRecord, STAFF_ACCOUNTS_KEY } from "../services/demo-auth.js";
import {
  SHARED_VEHICLE_STATUSES,
  VEHICLE_AVAILABILITY_STORAGE_KEY,
  readVehicleStatuses,
  saveVehicleStatus,
  seedVehicleStatuses,
} from "../services/vehicle-availability.js";

const STORAGE_KEY = "ridewise-manager-dashboard-demo-v1";
const STAFF_DASHBOARD_STORAGE_KEY = "ridewise-staff-dashboard-demo-v1";
const PAGE_TITLES = {
  overview: "Overview",
  analytics: "Analytics & reports",
  vehicles: "Vehicle management",
  reservations: "Reservation management",
  payments: "Payment management",
  staff: "Staff management",
  customers: "Customer management",
  policies: "Pricing & policies",
  profile: "Manager profile",
};
const RESERVATION_STATUSES = ["Pending", "Confirmed", "Active Rental", "Completed", "Rejected", "Cancelled"];
const VEHICLE_STATUSES = SHARED_VEHICLE_STATUSES;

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

function readState(onError) {
  const defaults = createManagerDemoData();
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      return defaults;
    }
    const parsed = JSON.parse(saved);
    for (const key of ["vehicles", "reservations", "payments", "staff"]) {
      if (!Array.isArray(parsed[key])) {
        throw new Error(`Saved ${key} data is invalid.`);
      }
    }
    if (!parsed.profile || typeof parsed.profile !== "object" || !parsed.policies || typeof parsed.policies !== "object") {
      throw new Error("Saved profile or policy data is invalid.");
    }
    return {
      ...defaults,
      ...parsed,
      profile: { ...defaults.profile, ...parsed.profile },
      policies: { ...defaults.policies, ...parsed.policies },
    };
  } catch (error) {
    onError(`Saved manager demo data could not be loaded. Original demo records are shown. ${error instanceof Error ? error.message : String(error)}`);
    return defaults;
  }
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

  const toast = root.querySelector("[data-manager-toast]");
  let toastTimeout;
  let state = readState((message) => showMessage(message, true));
  let handoverBookings = readHandoverBookings((message) => showMessage(message, true));

  function showMessage(message, isError = false) {
    toast.textContent = message;
    toast.classList.toggle("manager-toast--success", !isError);
    toast.hidden = false;
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      toast.hidden = true;
    }, 5000);
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      showMessage(`Could not save this demo change in this browser. ${error instanceof Error ? error.message : String(error)}`, true);
      return false;
    }
  }

  function applyVehicleStatuses(seedMissing = false) {
    const statuses = seedMissing
      ? seedVehicleStatuses(state.vehicles)
      : readVehicleStatuses(state.vehicles);
    for (const vehicle of state.vehicles) {
      vehicle.status = statuses.get(vehicle.id);
    }
  }

  try {
    applyVehicleStatuses(true);
  } catch (error) {
    for (const vehicle of state.vehicles) {
      vehicle.status = "Unavailable";
    }
    showMessage(`Vehicle availability could not be synchronized. ${error instanceof Error ? error.message : String(error)}`, true);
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
    const payments = getPayments();
    const paidPayments = payments.filter(countsTowardRevenue);
    const revenue = paidPayments
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const monthKey = localDate().slice(0, 7);
    const monthlyRevenue = paidPayments
      .filter((payment) => String(payment.date || "").slice(0, 7) === monthKey)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const stats = {
      totalRevenue: `$${revenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      monthlyRevenue: `$${monthlyRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      totalBookings: bookings.length,
      totalVehicles: state.vehicles.length,
      availableVehicles: state.vehicles.filter((vehicle) => vehicle.status === "Available").length,
      rentedVehicles: state.vehicles.filter((vehicle) => vehicle.status === "Rented").length,
      totalCustomers: new Set(state.reservations.map((reservation) => reservation.customer.email)).size,
      pendingReservations: state.reservations.filter((reservation) => reservation.status === "Pending").length,
    };
    for (const [name, value] of Object.entries(stats)) {
      root.querySelector(`[data-manager-stat="${name}"]`).textContent = String(value);
    }

    const firstName = state.profile.name.trim().split(/\s+/)[0] || "Manager";
    root.querySelector("[data-manager-welcome]").textContent = `Good day, ${firstName}`;
    root.querySelector("[data-manager-range-label]").textContent = `${formatDate(from)} – ${formatDate(to)} · Local demo figures`;
    const subtitles = root.querySelectorAll("[data-manager-stat-caption]");
    subtitles.forEach((caption) => {
      caption.textContent = caption.dataset.managerStatCaption === "fixed"
        ? "Two-wheel fleet only"
        : caption.dataset.managerStatCaption === "all-time"
          ? "All-time paid transactions"
          : periodCaption(root.querySelector("[data-manager-period]").value);
    });
  }

  function renderHandoverAlerts() {
    const alerts = handoverBookings.flatMap((booking) => [
      booking.pickupRecordedAt ? { booking, action: "Pickup recorded", at: booking.pickupRecordedAt } : null,
      booking.returnRecordedAt ? { booking, action: "Return completed", at: booking.returnRecordedAt } : null,
    ]).filter(Boolean).sort((first, second) => second.at.localeCompare(first.at));
    const container = root.querySelector("[data-handover-alerts]");
    root.querySelector("[data-handover-alert-count]").textContent =
      `${alerts.length} staff handover update${alerts.length === 1 ? "" : "s"} · refreshes across open demo tabs`;
    container.innerHTML = alerts.length
      ? alerts.map(({ booking, action, at }) => `
        <article class="manager-handover-alert">
          <div><strong>${escapeHTML(action)} · ${escapeHTML(booking.id)}</strong><small>${escapeHTML(booking.customer?.name || "Customer name not recorded")} · ${escapeHTML(booking.vehicleName || "Vehicle not recorded")}</small></div>
          <dl>
            <div><dt>Phone</dt><dd>${escapeHTML(booking.customer?.phone || "Not recorded")}</dd></div>
            <div><dt>Vehicle type</dt><dd>${escapeHTML(booking.handoverVehicleType || booking.categoryLabel || "Not recorded")}</dd></div>
            <div><dt>Identity card</dt><dd>${escapeHTML(booking.customer?.identityCardNumber || "Not recorded")}</dd></div>
            <div><dt>Scheduled pickup</dt><dd>${escapeHTML(formatDate(booking.startDate))}</dd></div>
            <div><dt>Scheduled return</dt><dd>${escapeHTML(formatDate(booking.returnDate))}</dd></div>
            <div><dt>Actual return date</dt><dd>${escapeHTML(formatDate(booking.actualReturnDate))}</dd></div>
            <div><dt>Return condition</dt><dd>${action === "Return completed" ? escapeHTML(booking.returnCondition || "Not recorded") : "—"}</dd></div>
            <div><dt>Additional charges</dt><dd>${action === "Return completed" ? booking.paymentReport ? `$${Number(booking.paymentReport.additionalCharges).toFixed(2)}` : `$${Number(booking.extraCharges || 0).toFixed(2)}` : "—"}</dd></div>
            <div><dt>Payment status</dt><dd>${action === "Return completed" ? escapeHTML(booking.paymentReport?.status || "Not submitted") : "—"}</dd></div>
            <div><dt>Total amount paid</dt><dd>${action === "Return completed" && booking.paymentReport ? `$${Number(booking.paymentReport.totalAmountPaid).toFixed(2)}` : "—"}</dd></div>
            <div><dt>Completed by</dt><dd>${action === "Return completed" ? escapeHTML(booking.paymentReport?.staffName || "Not recorded") : "—"}</dd></div>
            <div><dt>Return photos</dt><dd>${action === "Return completed" ? escapeHTML(booking.returnPhotoNames?.join(", ") || "None uploaded") : "—"}</dd></div>
            ${action === "Return completed" && booking.returnDamageDescription ? `<div><dt>Return notes</dt><dd>${escapeHTML(booking.returnDamageDescription)}</dd></div>` : ""}
            <div><dt>Handover recorded</dt><dd>${escapeHTML(new Date(at).toLocaleString())}</dd></div>
          </dl>
        </article>`).join("")
      : '<div class="manager-handover-empty">Pickup and return updates from staff will appear here.</div>';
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
    return period === "week" ? "Selected week · demo data" : period === "year" ? "Selected year · demo data" : period === "custom" ? "Selected dates · demo data" : "This month · demo data";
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
        <strong>$${months.reduce((sum, month) => sum + month.amount, 0).toLocaleString()} recorded demo revenue</strong>
        <span>Successful payments only · demo data</span>`;
    }
    const countByStatus = RESERVATION_STATUSES
      .map((status) => ({ status, count: state.reservations.filter((reservation) => reservation.status === status).length }))
      .filter((item) => item.count);
    root.querySelector('[data-chart="bookings"]').innerHTML = `
      <div class="manager-chart-breakdown">${countByStatus.map((item) => `<span><i class="manager-status manager-status--${statusClass(item.status)}">${escapeHTML(item.status)}</i><strong>${item.count}</strong></span>`).join("")}</div>
      <strong>${state.reservations.length} sample reservations</strong><span>Counts update when you change reservation status.</span>`;
    const categories = new Map();
    for (const reservation of state.reservations.filter((item) => item.status === "Completed")) {
      categories.set(reservation.category, (categories.get(reservation.category) || 0) + 1);
    }
    root.querySelector('[data-chart="categories"]').innerHTML = `
      <div class="manager-chart-breakdown">${[...categories].map(([category, count]) => `<span><i>${escapeHTML(category.replaceAll("-", " "))}</i><strong>${count}</strong></span>`).join("") || "<span>No completed demo rentals yet.</span>"}</div>
      <strong>Completed demo rentals</strong><span>Category totals are calculated from sample rentals.</span>`;

    const popular = new Map();
    for (const reservation of state.reservations.filter((item) => item.status === "Completed")) {
      popular.set(reservation.vehicleId, (popular.get(reservation.vehicleId) || 0) + 1);
    }
    for (const category of ["motorcycle", "bicycle"]) {
      const top = [...popular.entries()]
        .filter(([vehicleId]) => state.vehicles.find((vehicle) => vehicle.id === vehicleId)?.category.includes(category))
        .sort((first, second) => second[1] - first[1])[0];
      const container = root.querySelector(`[data-popular="${category}"]`);
      const vehicle = top && state.vehicles.find((item) => item.id === top[0]);
      container.textContent = vehicle ? `${vehicle.name} · ${top[1]} completed rental${top[1] === 1 ? "" : "s"}` : "No completed demo rentals yet.";
    }
  }

  function renderVehicles() {
    const query = root.querySelector('[data-manager-search="vehicles"]').value.trim().toLowerCase();
    const category = root.querySelector('[data-manager-filter="vehicle-category"]').value;
    const status = root.querySelector('[data-manager-filter="vehicle-status"]').value;
    const vehicles = state.vehicles.filter((vehicle) =>
      `${vehicle.name} ${vehicle.brand} ${vehicle.model}`.toLowerCase().includes(query)
      && vehicle.status !== "Rented"
      && (!category || vehicle.category === category)
      && (!status || vehicle.status === status),
    );
    root.querySelector('[data-manager-empty="vehicles"]').hidden = vehicles.length > 0;
    root.querySelector('[data-manager-table="vehicles"]').innerHTML = vehicles.map((vehicle) => {
      const statusControl = `<label class="manager-row-control"><span class="visually-hidden">Status for ${escapeHTML(vehicle.name)}</span><select aria-label="Status for ${escapeHTML(vehicle.name)}" data-vehicle-status="${escapeHTML(vehicle.id)}">${VEHICLE_STATUSES.map((value) => `<option${value === vehicle.status ? " selected" : ""}>${value}</option>`).join("")}</select><button class="manager-small-button" type="button" data-save-vehicle="${escapeHTML(vehicle.id)}">Save</button></label>`;
      return `
        <tr>
          <td><strong>${escapeHTML(vehicle.name)}</strong><small class="manager-table__secondary">${escapeHTML(vehicle.brand)} · ${escapeHTML(vehicle.model)}</small></td>
          <td>${escapeHTML(vehicle.categoryLabel)}</td>
          <td>$${Number(vehicle.pricePerDay).toFixed(2)}</td>
          <td>$${Number(vehicle.deposit).toFixed(2)}</td>
          <td><span class="manager-status manager-status--${statusClass(vehicle.status)}">${escapeHTML(vehicle.status)}</span></td>
          <td>${statusControl}</td>
        </tr>`;
    }).join("");
  }

  function renderReservations() {
    const query = root.querySelector('[data-manager-search="reservations"]').value.trim().toLowerCase();
    const status = root.querySelector('[data-manager-filter="reservation-status"]').value;
    const records = state.reservations.filter((item) =>
      `${item.id} ${item.customer.name} ${item.customer.email} ${item.vehicleName}`.toLowerCase().includes(query)
      && (!status || item.status === status),
    );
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
    const type = root.querySelector('[data-manager-filter="payment-type"]').value;
    const status = root.querySelector('[data-manager-filter="payment-status"]').value;
    const payments = getPayments().filter((payment) =>
      `${payment.id} ${payment.bookingId} ${payment.customer.name} ${payment.customer.email} ${payment.vehicleName || ""} ${payment.report?.staffName || ""}`.toLowerCase().includes(query)
      && (!type || payment.type === type)
      && (!status || payment.status === status),
    );
    root.querySelector('[data-manager-empty="payments"]').hidden = payments.length > 0;
    root.querySelector('[data-manager-table="payments"]').innerHTML = payments.map((payment) => `
      <tr><td><strong>${escapeHTML(payment.id)}</strong></td><td>${escapeHTML(payment.bookingId)}</td>
        <td>${escapeHTML(payment.customer.name)}<small class="manager-table__secondary">${escapeHTML(payment.customer.email || payment.customer.phone || "")}</small></td>
        <td>${escapeHTML(payment.type)}</td><td>$${Number(payment.amount).toFixed(2)}</td><td>${formatDate(payment.date)}</td>
        <td><span class="manager-status manager-status--${statusClass(payment.status)}">${escapeHTML(payment.status)}</span></td></tr>`).join("");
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
        <td>${escapeHTML(member.activity || "New account")}</td>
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

  function updateStaffStatus(member, status) {
    const rawAccounts = window.localStorage.getItem(STAFF_ACCOUNTS_KEY);
    const accounts = rawAccounts ? JSON.parse(rawAccounts) : [];
    const account = accounts.find((item) => item.email.toLowerCase() === member.email.toLowerCase());
    if (account) {
      account.active = status === "Active";
      window.localStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(accounts));
    }
    member.status = status;
    if (saveState()) {
      renderAll();
    }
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
  root.querySelector("[data-export-handover]").addEventListener("click", exportHandoverCsv);
  window.addEventListener("storage", (event) => {
    if (event.key === VEHICLE_AVAILABILITY_STORAGE_KEY) {
      try {
        applyVehicleStatuses();
        renderAll();
        showMessage("Vehicle availability was updated in another dashboard.");
      } catch (error) {
        for (const vehicle of state.vehicles) {
          vehicle.status = "Unavailable";
        }
        renderAll();
        showMessage(`Vehicle availability could not be refreshed. ${error instanceof Error ? error.message : String(error)}`, true);
      }
      return;
    }
    if (event.key === STORAGE_KEY) {
      try {
        const updatedState = JSON.parse(event.newValue || "null");
        if (!updatedState || !Array.isArray(updatedState.staff)) {
          throw new Error("Saved manager staff data has an invalid format.");
        }
        state.staff = updatedState.staff;
        renderStaff();
        showMessage("Staff profile was updated in another dashboard.");
      } catch (error) {
        showMessage(`Staff profiles could not be refreshed. ${error instanceof Error ? error.message : String(error)}`, true);
      }
      return;
    }
    if (event.key !== STAFF_DASHBOARD_STORAGE_KEY) {
      return;
    }
    try {
      handoverBookings = parseHandoverBookings(event.newValue);
      renderHandoverAlerts();
      renderPayments();
      renderCustomers();
      renderOverview();
      renderAnalytics();
      showMessage("New staff pickup/return activity is available in the handover alerts.");
    } catch (error) {
      showMessage(`Staff handover alerts could not be refreshed. ${error instanceof Error ? error.message : String(error)}`, true);
    }
  });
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
    showMessage("Custom reporting dates applied to the demo overview.");
  });

  root.querySelectorAll("[data-open-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById(button.dataset.openDialog);
      if (!(dialog instanceof HTMLDialogElement)) {
        throw new Error("The requested manager dialog is missing.");
      }
      dialog.showModal();
    });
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

  root.querySelector('[data-manager-table="vehicles"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-save-vehicle]");
    if (!button) {
      return;
    }
    try {
      applyVehicleStatuses();
    } catch (error) {
      showMessage(`Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`, true);
      return;
    }
    const vehicle = state.vehicles.find((item) => item.id === button.dataset.saveVehicle);
    const select = root.querySelector(`[data-vehicle-status="${CSS.escape(button.dataset.saveVehicle)}"]`);
    if (!vehicle || !select || !VEHICLE_STATUSES.includes(select.value)) {
      showMessage("That vehicle or status is no longer available.", true);
      return;
    }
    if (vehicle.status === "Rented" && select.value !== "Rented") {
      renderVehicles();
      showMessage("Rented vehicles are updated when their rental is completed.", true);
      return;
    }
    try {
      saveVehicleStatus(vehicle.id, select.value);
    } catch (error) {
      showMessage(`Vehicle availability could not be saved. ${error instanceof Error ? error.message : String(error)}`, true);
      return;
    }
    vehicle.status = select.value;
    const persisted = saveState();
    renderAll();
    if (persisted) {
      showMessage("Vehicle status updated in the local demo.");
    }
  });

  root.querySelector('[data-manager-table="reservations"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-reservation-action]");
    if (!button) {
      return;
    }
    const reservation = state.reservations.find((item) => item.id === button.dataset.reservationAction);
    if (!reservation) {
      showMessage("That reservation is no longer available.", true);
      return;
    }
    const nextStatus = { Pending: "Confirmed", Confirmed: "Active Rental", "Active Rental": "Completed" }[reservation.status];
    if (!nextStatus) {
      return;
    }
    try {
      applyVehicleStatuses();
    } catch (error) {
      showMessage(`Vehicle availability could not be checked. ${error instanceof Error ? error.message : String(error)}`, true);
      return;
    }
    const vehicle = state.vehicles.find((item) => item.id === reservation.vehicleId);
    if (nextStatus === "Active Rental") {
      if (!vehicle || vehicle.status !== "Available") {
        showMessage("This vehicle is not available and cannot start a rental.", true);
        return;
      }
      try {
        saveVehicleStatus(vehicle.id, "Rented");
      } catch (error) {
        showMessage(`Vehicle availability could not be saved. ${error instanceof Error ? error.message : String(error)}`, true);
        return;
      }
      vehicle.status = "Rented";
    } else if (nextStatus === "Completed" && vehicle?.status === "Rented") {
      try {
        saveVehicleStatus(vehicle.id, "Available");
      } catch (error) {
        showMessage(`Vehicle availability could not be saved. ${error instanceof Error ? error.message : String(error)}`, true);
        return;
      }
      vehicle.status = "Available";
    }
    reservation.status = nextStatus;
    const persisted = saveState();
    renderAll();
    if (persisted) {
      showMessage(`Reservation ${reservation.id} moved to ${nextStatus} in the local demo.`);
    }
  });

  root.querySelector('[data-manager-table="staff"]').addEventListener("click", (event) => {
    const button = event.target.closest("[data-toggle-staff]");
    if (!button) {
      return;
    }
    const member = state.staff.find((item) => item.id === button.dataset.toggleStaff);
    if (!member) {
      showMessage("That staff account is no longer available.", true);
      return;
    }
    try {
      updateStaffStatus(member, member.status === "Active" ? "Inactive" : "Active");
      showMessage(`Staff account ${member.status.toLowerCase()} in the local demo.`);
    } catch (error) {
      showMessage(`Could not update this account. ${error instanceof Error ? error.message : String(error)}`, true);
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

  root.querySelector("[data-manager-form='vehicle']").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    const categoryLabels = {
      motorcycle: "Motorcycle",
      "electric-motorcycle": "Electric motorcycle",
      bicycle: "Bicycle",
      "electric-bicycle": "Electric bicycle",
    };
    const name = String(data.get("name")).trim();
    if (state.vehicles.some((vehicle) => vehicle.name.toLowerCase() === name.toLowerCase())) {
      showMessage("A vehicle with that name already exists in the demo fleet.", true);
      return;
    }
    state.vehicles.push({
      id: `demo-${Date.now()}`,
      name,
      brand: "Ridewise Demo",
      model: "New listing",
      category: String(data.get("category")),
      categoryLabel: categoryLabels[data.get("category")],
      pricePerDay: Number(data.get("dailyPrice")),
      deposit: Number(data.get("deposit")),
      status: "Available",
    });
    if (saveState()) {
      form.reset();
      document.getElementById("vehicle-dialog").close();
      renderAll();
      showMessage("Vehicle added to the local demo fleet.");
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
      const savedAccounts = JSON.parse(window.localStorage.getItem(STAFF_ACCOUNTS_KEY) || "[]");
      if (!Array.isArray(savedAccounts)) {
        throw new Error("Saved demo staff accounts have an invalid format.");
      }
      if (savedAccounts.some((account) => account.email.toLowerCase() === email)
        || state.staff.some((member) => member.email.toLowerCase() === email)
        || ["staff.demo@ridewise.test", "manager.demo@ridewise.test"].includes(email)) {
        throw new Error("A staff or demo account already uses that email address.");
      }
      const account = {
        id: `ST-${Date.now()}`,
        name: String(data.get("name")).trim(),
        email,
        phone: String(data.get("phone")).trim(),
        role: "STAFF",
        active: true,
        passwordRecord: await createDemoPasswordRecord(password),
      };
      const previousAccounts = window.localStorage.getItem(STAFF_ACCOUNTS_KEY);
      window.localStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify([...savedAccounts, account]));
      state.staff.push({
        id: account.id,
        name: account.name,
        email: account.email,
        phone: account.phone,
        role: "Staff",
        status: "Active",
        activity: "New account",
      });
      if (!saveState()) {
        state.staff.pop();
        if (previousAccounts === null) {
          window.localStorage.removeItem(STAFF_ACCOUNTS_KEY);
        } else {
          window.localStorage.setItem(STAFF_ACCOUNTS_KEY, previousAccounts);
        }
        return;
      }
      form.reset();
      document.getElementById("staff-dialog").close();
      renderAll();
      showMessage("Staff account created. They can now sign in on this browser using the email and password.");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : String(error), true);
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

  for (const button of root.querySelectorAll("[data-manager-action]")) {
    button.addEventListener("click", () => {
      const action = button.dataset.managerAction;
      if (action === "change-password") {
        showMessage("A manager password cannot be changed in this frontend-only demo.", true);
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
    if (window.confirm("This is a local demo without a secure manager session. Return to the sign-in page?")) {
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
  root.querySelector("[data-manager-api-alert]").innerHTML = '<i class="fa-solid fa-circle-info" aria-hidden="true"></i><span><strong>Demo mode · saved only in this browser.</strong> These sample records and actions let you test the dashboard. Local demo staff accounts are not secure authentication and must not be used in production.</span>';
  root.querySelector("[data-manager-period]").dispatchEvent(new Event("change"));
  renderAll();
}
