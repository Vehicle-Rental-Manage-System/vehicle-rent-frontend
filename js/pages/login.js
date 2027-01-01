import { loginWithApi } from "../services/api.js";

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
  notice.textContent = "Sign in with an active staff or manager account stored in the system database.";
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
      const user = await loginWithApi(email, password);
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
