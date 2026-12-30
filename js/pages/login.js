import { loginWithApi, logout } from "../services/api.js";
import {
  DEMO_STAFF_SESSION_KEY,
  STAFF_ACCOUNTS_KEY,
  verifyDemoPassword,
} from "../services/demo-auth.js";

const DEMO_MANAGER_EMAIL = "manager.demo@ridewise.test";
const DEMO_MANAGER_PASSWORD = "ManagerDemo2026!";

function loginWithLocalDemoManager(email, password) {
  if (
    email.trim().toLowerCase() !== DEMO_MANAGER_EMAIL ||
    password !== DEMO_MANAGER_PASSWORD
  ) {
    return null;
  }

  logout();
  window.sessionStorage.removeItem(DEMO_STAFF_SESSION_KEY);
  return { fullName: "Alex Morgan", role: "manager" };
}

async function loginWithLocalDemoStaff(email, password) {
  let accounts;
  try {
    accounts = JSON.parse(window.localStorage.getItem(STAFF_ACCOUNTS_KEY) || "[]");
  } catch (error) {
    throw new Error(`Saved demo staff accounts could not be read. ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!Array.isArray(accounts)) {
    throw new Error("Saved demo staff accounts have an invalid format.");
  }

  const account = accounts.find((candidate) =>
    candidate &&
    typeof candidate.email === "string" &&
    candidate.email.trim().toLowerCase() === email.trim().toLowerCase()
  );
  if (
    !account ||
    account.active !== true ||
    typeof account.name !== "string" ||
    typeof account.passwordRecord !== "object" ||
    account.passwordRecord === null
  ) {
    return null;
  }
  if (!(await verifyDemoPassword(password, account.passwordRecord))) {
    return null;
  }

  logout();
  window.sessionStorage.setItem(
    DEMO_STAFF_SESSION_KEY,
    JSON.stringify({
      id: account.id,
      name: account.name,
      email: account.email,
      phone: typeof account.phone === "string" ? account.phone : "",
    }),
  );
  return { fullName: account.name, role: "staff" };
}

export function initializeLoginPage(rootPath) {
  const root = document.querySelector("[data-login-page]");
  const form = root?.querySelector("[data-login-form]");
  const submitButton = root?.querySelector("[data-login-submit]");
  const submitLabel = root?.querySelector("[data-login-submit-label]");
  const passwordInput = root?.querySelector("#login-password");
  const passwordToggle = root?.querySelector("[data-toggle-password]");
  const notice = root?.querySelector("[data-login-notice]");
  const error = root?.querySelector("[data-login-error]");
  const success = root?.querySelector("[data-login-success]");
  if (!(form instanceof HTMLFormElement) || !(submitButton instanceof HTMLButtonElement) || !submitLabel || !(passwordInput instanceof HTMLInputElement) || !(passwordToggle instanceof HTMLButtonElement) || !notice || !error || !success) {
    throw new Error("The login page is missing required content.");
  }
  notice.textContent = "Live accounts are checked by the Node.js API and MySQL. Staff accounts created in the manager demo are stored in this browser and can only sign in here.";
  notice.hidden = false;
  const showError = message => { error.textContent = message; error.hidden = false; success.hidden = true; };
  const showSuccess = message => { success.textContent = message; success.hidden = false; error.hidden = true; };
  passwordToggle.addEventListener("click", () => {
    const visible = passwordInput.type === "password";
    passwordInput.type = visible ? "text" : "password";
    passwordToggle.setAttribute("aria-pressed", String(visible));
    passwordToggle.setAttribute("aria-label", visible ? "Hide password" : "Show password");
    passwordToggle.querySelector("i").className = visible ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
  });
  form.addEventListener("submit", async event => {
    event.preventDefault(); error.hidden = true; success.hidden = true;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    submitButton.disabled = true; submitLabel.textContent = "Signing in…";
    try {
      const email = String(data.get("email")).trim();
      const password = String(data.get("password"));
      let user;
      try {
        user = await loginWithApi(email, password);
        window.sessionStorage.removeItem(DEMO_STAFF_SESSION_KEY);
      } catch (apiError) {
        user = loginWithLocalDemoManager(email, password);
        if (!user) {
          user = await loginWithLocalDemoStaff(email, password);
        }
        if (!user) {
          throw apiError;
        }
      }
      passwordInput.value = "";
      const isManager = ["manager", "owner", "admin"].includes(String(user.role).toLowerCase());
      showSuccess(`Welcome, ${user.fullName}. Opening your ${isManager ? "manager" : "staff"} dashboard…`);
      window.location.assign(`${rootPath}pages/${isManager ? "manager" : "staff"}/dashboard.html`);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Login failed. Please try again.");
      submitButton.disabled = false; submitLabel.textContent = "Login";
    }
  });
}
