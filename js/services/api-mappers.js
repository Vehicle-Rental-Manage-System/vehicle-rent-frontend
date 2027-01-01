const BOOKING_STATUSES = {
  pending: "Pending",
  confirmed: "Confirmed",
  rejected: "Rejected",
  picked_up: "Active Rental",
  completed: "Completed",
  cancelled: "Cancelled",
  overdue: "Overdue",
};

const PAYMENT_TYPES = {
  deposit: "Security deposit",
  payment: "Rental payment",
  refund: "Refund",
};

const PAYMENT_METHODS = {
  cash: "Cash",
  aba: "ABA",
  bank_transfer: "Bank transfer",
  card: "Card (recorded)",
};

const PAYMENT_STATUSES = {
  pending: "Pending",
  paid: "Paid",
  refunded: "Refunded",
  voided: "Voided",
};

const STAFF_ROLES = {
  staff: "Staff",
  manager: "Manager",
};

function dateOnly(value, fieldName) {
  if (typeof value !== "string" || !value) {
    throw new Error(`The backend returned an invalid ${fieldName}.`);
  }
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new Error(`The backend returned an invalid ${fieldName}.`);
  }
  return date;
}

function requiredText(value, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`The backend response is missing ${fieldName}.`);
  }
  return value.trim();
}

export function mapApiStaff(record) {
  if (!record || typeof record !== "object") {
    throw new Error("The backend returned an invalid staff account.");
  }

  const roleKey = requiredText(record.role, "staff role").toLowerCase();
  const role = STAFF_ROLES[roleKey];
  const activeValue = record.is_active;
  if (
    !role
    || ![true, false, 1, 0, "1", "0"].includes(activeValue)
  ) {
    throw new Error("The backend returned invalid staff account details.");
  }

  return {
    id: String(record.staff_id),
    name: requiredText(record.full_name, "staff name"),
    email: requiredText(record.email, "staff email"),
    phone: typeof record.phone === "string" ? record.phone : "",
    role,
    status: activeValue === true || activeValue === 1 || activeValue === "1"
      ? "Active"
      : "Inactive",
  };
}

export function mapApiVehicle(record) {
  if (!record || typeof record !== "object") {
    throw new Error("The backend returned an invalid vehicle.");
  }

  const categoryLabel = requiredText(record.vehicle_category, "vehicle category");
  const categoryText = `${categoryLabel} ${typeof record.vehicle_type === "string" ? record.vehicle_type : ""}`
    .toLowerCase();
  const category = /electric/.test(categoryText) && /motor|scooter/.test(categoryText)
    ? "electric-motorcycle"
    : /motor|scooter/.test(categoryText)
      ? "motorcycle"
      : /electric/.test(categoryText) && /bike|bicycle/.test(categoryText)
        ? "electric-bicycle"
        : /bike|bicycle/.test(categoryText)
          ? "bicycle"
          : categoryLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!Array.isArray(record.rate_plans)) {
    throw new Error("The backend returned invalid vehicle rate plans.");
  }
  const statusKey = typeof record.status === "string" ? record.status.toLowerCase() : "available";
  const statusLabels = {
    available: "Available",
    rented: "Rented",
    unavailable: "Unavailable",
    maintenance: "Maintenance",
    damaged: "Damaged",
  };
  if (!statusLabels[statusKey]) {
    throw new Error(`The backend returned an unsupported vehicle status: ${statusKey}.`);
  }

  return {
    id: String(record.vehicle_id),
    name: requiredText(record.make_model, "vehicle name"),
    plateNumber: requiredText(record.plate_number, "vehicle plate number"),
    year: record.year == null ? null : Number(record.year),
    color: typeof record.color === "string" ? record.color : "",
    categoryLabel,
    category,
    ratePlans: record.rate_plans.map((plan) => {
      const pricePerDay = Number(plan.price_24h);
      const extraHourRate = Number(plan.extra_hour_rate);
      const deposit = Number(plan.deposit_amount);
      const kmLimit24h = Number(plan.km_limit_24h);
      if (
        !Number.isFinite(pricePerDay) ||
        pricePerDay < 0 ||
        !Number.isFinite(extraHourRate) ||
        extraHourRate < 0 ||
        !Number.isFinite(deposit) ||
        deposit < 0 ||
        !Number.isInteger(kmLimit24h) ||
        kmLimit24h <= 0
      ) {
        throw new Error("The backend returned invalid vehicle pricing.");
      }
      return {
        id: String(plan.rate_plan_id),
        name: requiredText(plan.rate_plan_name, "rate plan"),
        pricePerDay,
        extraHourRate,
        deposit,
        kmLimit24h,
      };
    }),
    photoPath: typeof record.photo_path === "string" ? record.photo_path : "",
    status: statusLabels[statusKey],
  };
}

export function mapApiBooking(record) {
  if (!record || typeof record !== "object") {
    throw new Error("The backend returned an invalid booking.");
  }
  const rawStatus = requiredText(record.status, "status").toLowerCase();
  const status = BOOKING_STATUSES[rawStatus];
  if (!status) {
    throw new Error(`The backend returned an unsupported booking status: ${rawStatus}.`);
  }

  const customerName = requiredText(record.tourist_name, "customer name");
  const vehicleName = requiredText(record.make_model, "vehicle name");
  const plateNumber = requiredText(record.plate_number, "vehicle plate number");
  const startDate = dateOnly(record.pickup_at, "pickup date");
  const returnDate = dateOnly(record.due_at, "return date");
  if (returnDate < startDate) {
    throw new Error("The backend booking has a return date before its pickup date.");
  }

  return {
    id: String(record.id),
    customer: {
      name: customerName,
      phone: typeof record.tourist_phone === "string" ? record.tourist_phone : "",
      email: typeof record.tourist_email === "string" ? record.tourist_email : "",
      identityCardNumber: typeof record.tourist_id_number === "string" ? record.tourist_id_number : "",
    },
    vehicleId: String(record.vehicle_id),
    vehicleName,
    categoryLabel: typeof record.vehicle_category === "string" ? record.vehicle_category : "Vehicle",
    category: typeof record.vehicle_category === "string" ? record.vehicle_category.toLowerCase() : "vehicle",
    startDate,
    returnDate,
    pickupLocation: plateNumber,
    status,
    amount: Number(record.quoted_total),
    raw: record,
  };
}

export function mapApiPayment(record) {
  if (!record || typeof record !== "object") {
    throw new Error("The backend returned an invalid payment.");
  }
  const purpose = requiredText(record.purpose, "payment purpose").toLowerCase();
  const statusKey = requiredText(record.status, "payment status").toLowerCase();
  const type = PAYMENT_TYPES[purpose];
  const methodKey = typeof record.method === "string" ? record.method.trim().toLowerCase() : "";
  const method = PAYMENT_METHODS[methodKey]
    || (typeof record.method === "string" ? record.method.trim() : "");
  const status = PAYMENT_STATUSES[statusKey];
  const amount = Number(record.amount);
  if (!type || !status || !Number.isFinite(amount) || amount < 0) {
    throw new Error("The backend returned invalid payment details.");
  }

  return {
    id: String(record.id),
    bookingId: String(record.booking_id),
    customer: {
      name: requiredText(record.tourist_name, "payment customer name"),
      phone: typeof record.tourist_phone === "string" ? record.tourist_phone : "",
      email: typeof record.tourist_email === "string" ? record.tourist_email : "",
    },
    vehicleName: typeof record.make_model === "string" ? record.make_model : "",
    type,
    method,
    amount,
    date: record.paid_at == null ? "" : dateOnly(record.paid_at, "payment date"),
    status,
    report: {
      staffName: typeof record.recorded_by_name === "string" ? record.recorded_by_name : "",
    },
    raw: record,
  };
}
