export const VEHICLE_AVAILABILITY_STORAGE_KEY = "ridewise-vehicle-availability-demo-v1";
export const SHARED_VEHICLE_STATUSES = ["Available", "Unavailable", "Rented", "Maintenance", "Damaged"];

function readStatusOverrides() {
  const saved = window.localStorage.getItem(VEHICLE_AVAILABILITY_STORAGE_KEY);
  if (!saved) {
    return {};
  }

  const parsed = JSON.parse(saved);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Saved vehicle availability has an invalid format.");
  }
  for (const [vehicleId, status] of Object.entries(parsed)) {
    if (!vehicleId || !SHARED_VEHICLE_STATUSES.includes(status)) {
      throw new Error("Saved vehicle availability contains an invalid status.");
    }
  }
  return parsed;
}

function defaultStatus(vehicle) {
  return vehicle.status || (vehicle.availability === "available" ? "Available" : "Unavailable");
}

export function readVehicleStatuses(vehicles) {
  const overrides = readStatusOverrides();
  return new Map(vehicles.map((vehicle) => [
    vehicle.id,
    Object.hasOwn(overrides, vehicle.id) ? overrides[vehicle.id] : defaultStatus(vehicle),
  ]));
}

export function seedVehicleStatuses(vehicles) {
  const overrides = readStatusOverrides();
  let changed = false;
  for (const vehicle of vehicles) {
    if (!Object.hasOwn(overrides, vehicle.id)) {
      const status = defaultStatus(vehicle);
      if (!SHARED_VEHICLE_STATUSES.includes(status)) {
        throw new Error(`Vehicle ${vehicle.id} has an invalid status.`);
      }
      overrides[vehicle.id] = status;
      changed = true;
    }
  }
  if (changed) {
    window.localStorage.setItem(VEHICLE_AVAILABILITY_STORAGE_KEY, JSON.stringify(overrides));
  }
  return new Map(vehicles.map((vehicle) => [vehicle.id, overrides[vehicle.id]]));
}

export function saveVehicleStatus(vehicleId, status) {
  if (!vehicleId || !SHARED_VEHICLE_STATUSES.includes(status)) {
    throw new Error("Choose a valid vehicle and availability status.");
  }
  const overrides = readStatusOverrides();
  overrides[vehicleId] = status;
  window.localStorage.setItem(VEHICLE_AVAILABILITY_STORAGE_KEY, JSON.stringify(overrides));
}
