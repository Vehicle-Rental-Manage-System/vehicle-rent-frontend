export const COMPARE_STORAGE_KEY = "ridewise-compare-vehicles";

const CATEGORY_GROUPS = {
  motorcycle: "motorcycle",
  "electric-motorcycle": "motorcycle",
  bicycle: "bicycle",
  "electric-bicycle": "bicycle",
};

export function readComparedVehicleIds() {
  let stored;
  try {
    stored = window.localStorage.getItem(COMPARE_STORAGE_KEY);
  } catch (error) {
    throw new Error("Your saved comparison list could not be accessed. Check your browser storage settings.", { cause: error });
  }

  if (stored === null) {
    return [];
  }

  let ids;
  try {
    ids = JSON.parse(stored);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Your saved comparison list is damaged. Clear the list from browser storage and try again.", { cause: error });
    }
    throw error;
  }

  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new Error("Your saved comparison list has an invalid format. Clear the list from browser storage and try again.");
  }

  return [...new Set(ids)];
}

function saveComparedVehicleIds(ids) {
  try {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(ids));
  } catch (error) {
    throw new Error("Your comparison list could not be saved. Check that browser storage is available.", { cause: error });
  }
}

export function getComparedVehicles(vehicles) {
  const ids = readComparedVehicleIds();
  return ids
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter(Boolean);
}

export function addVehicleToCompare(vehicle, vehicles) {
  const ids = readComparedVehicleIds();
  const selectedVehicles = ids
    .map((id) => vehicles.find((item) => item.id === id))
    .filter(Boolean);

  if (selectedVehicles.some((item) => item.id === vehicle.id)) {
    return "already-added";
  }

  const vehicleGroup = CATEGORY_GROUPS[vehicle.category];
  const selectedGroup = selectedVehicles.length
    ? CATEGORY_GROUPS[selectedVehicles[0].category]
    : null;

  if (!vehicleGroup || (selectedGroup && selectedGroup !== vehicleGroup)) {
    return "incompatible-category";
  }

  const validIds = selectedVehicles.map((item) => item.id);
  saveComparedVehicleIds([...validIds, vehicle.id]);
  return "added";
}

export function removeVehicleFromCompare(vehicleId, vehicles) {
  const ids = readComparedVehicleIds();
  const validIds = ids.filter((id) => vehicles.some((vehicle) => vehicle.id === id));
  saveComparedVehicleIds(validIds.filter((id) => id !== vehicleId));
}
