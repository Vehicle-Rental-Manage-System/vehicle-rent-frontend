import { verifyDemoPassword } from "../services/demo-auth.js";

const DEMO_ACCOUNTS = {
  staff: {
    email: "staff.demo@ridewise.test",
    password: "StaffDemo2026!",
    dashboard: "pages/staff/dashboard.html",
  },
  manager: {
    email: "manager.demo@ridewise.test",
    password: "ManagerDemo2026!",
    dashboard: "pages/manager/dashboard.html",
  },
};
const DEMO_STAFF_ACCOUNTS_KEY = "ridewise-demo-staff-accounts-v1";
const DEMO_STAFF_SESSION_KEY = "ridewise-demo-staff-session-v1";

function isLocalDemoHost() {
  return ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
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

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
    success.hidden = true;
  }

  function showSuccess(message) {
    success.textContent = message;
    success.hidden = false;
    error.hidden = true;
  }

  function setBusy(isBusy, label) {
    submitButton.disabled = isBusy;
    submitLabel.textContent = label;
    form.setAttribute("aria-busy", String(isBusy));
  }

  const localDemoEnabled = isLocalDemoHost();
  notice.textContent = localDemoEnabled
    ? "Local demo only: staff and manager sign-in is simulated in this browser and is not secure authentication."
    : "Staff and manager sign-in is available only in the local demo. No live authentication service is configured.";
  notice.hidden = false;

  passwordToggle.addEventListener("click", () => {
    const showPassword = passwordInput.type === "password";
    passwordInput.type = showPassword ? "text" : "password";
    passwordToggle.setAttribute("aria-pressed", String(showPassword));
    passwordToggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
    passwordToggle.querySelector("i").className = showPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    success.hidden = true;

    if (!form.reportValidity()) {
      return;
    }

    const formData = new FormData(form);
    const credentials = {
      email: String(formData.get("email")).trim(),
      password: String(formData.get("password")),
    };

    if (localDemoEnabled) {
      const demoRole = Object.keys(DEMO_ACCOUNTS).find((role) => {
        const account = DEMO_ACCOUNTS[role];
        return credentials.email.toLowerCase() === account.email && credentials.password === account.password;
      });
      if (demoRole) {
        const account = DEMO_ACCOUNTS[demoRole];
        passwordInput.value = "";
        showSuccess(`${demoRole === "staff" ? "Staff" : "Manager"} demo access granted. This is not a secure login; opening the demo dashboard…`);
        setBusy(true, "Opening demo…");
        window.setTimeout(() => {
          window.location.assign(`${rootPath}${account.dashboard}`);
        }, 450);
        return;
      }

      try {
        const savedAccounts = window.localStorage.getItem(DEMO_STAFF_ACCOUNTS_KEY);
        const accounts = savedAccounts ? JSON.parse(savedAccounts) : [];
        if (!Array.isArray(accounts)) {
          throw new Error("Saved local demo staff accounts have an invalid format.");
        }
        const staffAccount = accounts.find((account) => account.email?.toLowerCase() === credentials.email.toLowerCase());
        if (staffAccount) {
          if (!staffAccount.active) {
            showError("This local demo staff account is inactive. Ask the manager to reactivate it.");
            return;
          }
          if (!(await verifyDemoPassword(credentials.password, staffAccount.passwordRecord))) {
            showError("The email address or password is incorrect. Check your details and try again.");
            return;
          }
          window.sessionStorage.setItem(DEMO_STAFF_SESSION_KEY, JSON.stringify({
            email: staffAccount.email,
            name: staffAccount.name,
            phone: staffAccount.phone,
          }));
          passwordInput.value = "";
          showSuccess("Local demo staff sign-in successful. Opening the staff dashboard…");
          setBusy(true, "Opening staff…");
          window.setTimeout(() => {
            window.location.assign(`${rootPath}pages/staff/dashboard.html`);
          }, 450);
          return;
        }
      } catch (demoError) {
        showError(demoError instanceof Error ? demoError.message : "Could not read local demo accounts.");
        return;
      }
    }
    passwordInput.value = "";
    showError(localDemoEnabled
      ? "The email address or password is incorrect. Check your details and try again."
      : "Staff and manager sign-in is unavailable because this site has no authentication service.");
  });
}
