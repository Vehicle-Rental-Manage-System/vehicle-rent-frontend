const DEMO_ACCOUNTS_KEY = "ridewise-demo-customer-accounts-v1";

export function initializeRegistrationPage() {
  const root = document.querySelector("[data-register-page]");
  const form = root?.querySelector("[data-register-form]");
  const submitButton = root?.querySelector("[data-register-submit]");
  const submitLabel = root?.querySelector("[data-register-submit-label]");
  const nameInput = root?.querySelector("#register-name");
  const emailInput = root?.querySelector("#register-email");
  const phoneInput = root?.querySelector("#register-phone");
  const passwordInput = root?.querySelector("#register-password");
  const confirmPasswordInput = root?.querySelector("#register-confirm-password");
  const notice = root?.querySelector("[data-register-notice]");
  const error = root?.querySelector("[data-register-error]");
  const success = root?.querySelector("[data-register-success]");

  if (
    !(form instanceof HTMLFormElement)
    || !(submitButton instanceof HTMLButtonElement)
    || !submitLabel
    || !(nameInput instanceof HTMLInputElement)
    || !(emailInput instanceof HTMLInputElement)
    || !(phoneInput instanceof HTMLInputElement)
    || !(passwordInput instanceof HTMLInputElement)
    || !(confirmPasswordInput instanceof HTMLInputElement)
    || !notice
    || !error
    || !success
  ) {
    throw new Error("The registration page is missing required content.");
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

  notice.textContent = "Frontend-only demo: account details are saved only in this browser.";
  notice.hidden = false;

  root.querySelectorAll("[data-toggle-password]").forEach((toggle) => {
    if (!(toggle instanceof HTMLButtonElement)) {
      return;
    }

    const target = document.getElementById(toggle.dataset.togglePassword);
    const icon = toggle.querySelector("i");
    if (!(target instanceof HTMLInputElement) || !root.contains(target) || !icon) {
      throw new Error("A registration password toggle is not connected to its input.");
    }

    toggle.addEventListener("click", () => {
      const showPassword = target.type === "password";
      target.type = showPassword ? "text" : "password";
      toggle.setAttribute("aria-pressed", String(showPassword));
      toggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
      icon.className = showPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
    });
  });

  confirmPasswordInput.addEventListener("input", () => {
    confirmPasswordInput.setCustomValidity(
      confirmPasswordInput.value === passwordInput.value ? "" : "Passwords do not match.",
    );
  });

  passwordInput.addEventListener("input", () => {
    if (confirmPasswordInput.value) {
      confirmPasswordInput.setCustomValidity(
        confirmPasswordInput.value === passwordInput.value ? "" : "Passwords do not match.",
      );
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    success.hidden = true;
    confirmPasswordInput.setCustomValidity(
      confirmPasswordInput.value === passwordInput.value ? "" : "Passwords do not match.",
    );

    if (!form.reportValidity()) {
      return;
    }

    const formData = new FormData(form);
    const registrationDetails = {
      fullName: String(formData.get("fullName")).trim(),
      email: String(formData.get("email")).trim(),
      phone: String(formData.get("phone")).trim(),
      password: String(formData.get("password")),
      termsAccepted: formData.get("termsAccepted") === "on",
    };

    setBusy(true, "Creating account…");
    try {
      const savedAccounts = JSON.parse(window.localStorage.getItem(DEMO_ACCOUNTS_KEY) || "[]");
      if (!Array.isArray(savedAccounts)) {
        throw new Error("Saved demo accounts have an invalid format.");
      }
      if (savedAccounts.some((account) => account.email.toLowerCase() === registrationDetails.email.toLowerCase())) {
        throw new Error("A demo account with this email already exists.");
      }
      savedAccounts.push({
        fullName: registrationDetails.fullName,
        email: registrationDetails.email,
        phone: registrationDetails.phone,
      });
      window.localStorage.setItem(DEMO_ACCOUNTS_KEY, JSON.stringify(savedAccounts));

      passwordInput.value = "";
      confirmPasswordInput.value = "";
      showSuccess("Your frontend-only demo account was created. You can now use the login page.");
    } catch (registrationError) {
      showError(registrationError instanceof Error ? registrationError.message : "We couldn't create your demo account.");
    } finally {
      setBusy(false, "Create account");
    }
  });
}
