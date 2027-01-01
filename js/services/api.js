// Shared API client for the Ridewise frontend.
// Set window.RIDEWISE_API_URL before loading the frontend to use another backend.
const defaultApiHost = window.location.hostname || "localhost";
export const API_BASE_URL = window.RIDEWISE_API_URL || `http://${defaultApiHost}:5000/api`;
export function apiMediaUrl(path) {
  return path ? new URL(path, API_BASE_URL).href : "";
}
const TOKEN_KEY = "ridewise_access_token";
const USER_KEY = "ridewise_current_user";

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function getCurrentUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || "null"); }
  catch { return null; }
}
export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}
export async function apiRequest(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error(`Cannot connect to the backend at ${API_BASE_URL}. Start the backend and check the API URL.`);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || `Request failed (${response.status})`);
  return payload;
}

export function parseApiCollection(payload, key) {
  const collection = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.[key])
      ? payload[key]
      : Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.data?.[key])
          ? payload.data[key]
          : null;
  if (!collection) {
    throw new Error(`The backend returned an invalid ${key} response.`);
  }
  return collection;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function parseManagerSummaryResponse(payload) {
  const summary = isRecord(payload?.data)
    ? payload.data
    : isRecord(payload?.summary)
      ? payload.summary
      : payload;
  if (!isRecord(summary)) {
    throw new Error("The backend returned an invalid manager summary response.");
  }

  const rentals = summary.rentals || summary.bookings;
  const payments = summary.payments;
  const vehicles = summary.vehicles;
  const customers = summary.customers;
  if (
    !isRecord(rentals)
    || !isRecord(rentals.byStatus)
    || !isRecord(payments)
    || !isRecord(vehicles)
    || !isRecord(vehicles.byStatus)
    || !isRecord(customers)
  ) {
    throw new Error("The backend returned an invalid manager summary response.");
  }

  const netCollected = finiteNumber(payments.netCollected ?? summary.netCollected);
  const monthlyNetCollected = finiteNumber(payments.monthlyNetCollected);
  const totalRentals = finiteNumber(rentals.total);
  const totalVehicles = finiteNumber(vehicles.total);
  const totalCustomers = finiteNumber(customers.total);
  const activeRentals = finiteNumber(
    summary.activeRentals ?? rentals.byStatus.picked_up ?? rentals.byStatus.active ?? 0,
  );
  if (
    netCollected === null
    || monthlyNetCollected === null
    || totalRentals === null
    || totalVehicles === null
    || totalCustomers === null
    || activeRentals === null
  ) {
    throw new Error("The backend returned invalid manager summary totals.");
  }

  return {
    ...summary,
    bookings: summary.bookings || rentals,
    rentals,
    payments: { ...payments, netCollected, monthlyNetCollected },
    vehicles,
    customers,
    netCollected,
    activeRentals,
  };
}

const apiCollection = (path, key) =>
  apiRequest(path).then((payload) => parseApiCollection(payload, key));

export async function loginWithApi(email, password) {
  const result = await apiRequest("/auth/login", {
    method: "POST", body: JSON.stringify({ email, password }),
  });
  localStorage.setItem(TOKEN_KEY, result.token);
  localStorage.setItem(USER_KEY, JSON.stringify(result.user));
  return result.user;
}
export const api = {
  health: () => apiRequest("/health"),
  bookings: () => apiCollection("/bookings", "bookings"),
  startRental: data => apiRequest("/bookings", { method: "POST", body: JSON.stringify(data) }),
  booking: id => apiRequest(`/bookings/${encodeURIComponent(id)}`),
  availableVehicles: (pickupAt, dueAt) => {
    const query = new URLSearchParams({ pickupAt, dueAt });
    return apiCollection(`/vehicles/available?${query}`, "vehicles");
  },
  vehicles: () => apiCollection("/vehicles", "vehicles"),
  updateVehicleStatus: (id, status) => apiRequest(`/vehicles/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  }),
  updateVehicle: (id, data) => apiRequest(`/vehicles/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  }),
  deleteVehicle: id => apiRequest(`/vehicles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  createVehicle: data => apiRequest("/vehicles", { method: "POST", body: JSON.stringify(data) }),
  managerSummary: () => apiRequest("/reports/summary").then(parseManagerSummaryResponse),
  payments: () => apiCollection("/payments", "payments"),
  staff: () => apiCollection("/staff", "staff"),
  createStaff: data => apiRequest("/staff", { method: "POST", body: JSON.stringify(data) }),
  setStaffActive: (id, isActive) => apiRequest(`/staff/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  }),
  confirmBooking: id => apiRequest(`/bookings/${encodeURIComponent(id)}/confirm`, { method: "POST" }),
  rejectBooking: id => apiRequest(`/bookings/${encodeURIComponent(id)}/reject`, { method: "POST" }),
  pickupBooking: (id, note) => apiRequest(`/bookings/${encodeURIComponent(id)}/pickup`, { method: "POST", body: JSON.stringify({ note }) }),
  recordPayment: (bookingId, data) => apiRequest(`/bookings/${encodeURIComponent(bookingId)}/payments`, { method: "POST", body: JSON.stringify(data) }),
  voidPayment: (id, reason) => apiRequest(`/payments/${encodeURIComponent(id)}/void`, { method: "POST", body: JSON.stringify({ reason }) }),
  returnBooking: (bookingId, data = {}) => apiRequest(`/bookings/${encodeURIComponent(bookingId)}/return`, { method: "POST", body: JSON.stringify(data) }),
};
