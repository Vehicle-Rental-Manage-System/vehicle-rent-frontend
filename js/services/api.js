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
  bookings: () => apiRequest("/bookings"),
  startRental: data => apiRequest("/bookings", { method: "POST", body: JSON.stringify(data) }),
  booking: id => apiRequest(`/bookings/${encodeURIComponent(id)}`),
  availableVehicles: (pickupAt, dueAt) => {
    const query = new URLSearchParams({ pickupAt, dueAt });
    return apiRequest(`/vehicles/available?${query}`);
  },
  vehicles: () => apiRequest("/vehicles"),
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
  managerSummary: () => apiRequest("/reports/summary"),
  payments: () => apiRequest("/payments"),
  staff: () => apiRequest("/staff"),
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
