import { demoVehicles } from "./vehicles.js";

function dateOffset(offset) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function createManagerDemoData() {
  const initialVehicleStatuses = {
    "city-motorcycle": "Rented",
    "electric-motorcycle": "Rented",
    "city-bicycle": "Available",
    "electric-bicycle": "Damaged",
    "roadside-motorcycle": "Available",
    "urban-electric-motorcycle": "Unavailable",
    "parkside-bicycle": "Available",
    "city-electric-bicycle": "Available",
  };
  const vehicles = demoVehicles.map((vehicle) => ({
    ...vehicle,
    status: initialVehicleStatuses[vehicle.id] || (vehicle.availability === "available" ? "Available" : "Unavailable"),
  }));
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const reservations = [
    { id: "BK-2401", customer: { name: "Dara Vann", email: "dara@example.test", phone: "+855 12 000 104" }, vehicleId: "city-motorcycle", startDate: dateOffset(1), returnDate: dateOffset(3), status: "Pending", amount: 36 },
    { id: "BK-2402", customer: { name: "Mina Sok", email: "mina@example.test", phone: "+855 12 000 105" }, vehicleId: "electric-motorcycle", startDate: dateOffset(-1), returnDate: dateOffset(1), status: "Active Rental", amount: 48 },
    { id: "BK-2403", customer: { name: "Sokha Chann", email: "sokha@example.test", phone: "+855 12 000 106" }, vehicleId: "city-bicycle", startDate: dateOffset(-5), returnDate: dateOffset(-3), status: "Completed", amount: 16 },
    { id: "BK-2404", customer: { name: "Veasna Lim", email: "veasna@example.test", phone: "+855 12 000 107" }, vehicleId: "roadside-motorcycle", startDate: dateOffset(2), returnDate: dateOffset(4), status: "Confirmed", amount: 56 },
    { id: "BK-2405", customer: { name: "Nita Khem", email: "nita@example.test", phone: "+855 12 000 102" }, vehicleId: "parkside-bicycle", startDate: dateOffset(-12), returnDate: dateOffset(-10), status: "Completed", amount: 24 },
    { id: "BK-2406", customer: { name: "Mina Sok", email: "mina@example.test", phone: "+855 12 000 105" }, vehicleId: "city-bicycle", startDate: dateOffset(-2), returnDate: dateOffset(-1), status: "Cancelled", amount: 8 },
  ].map((reservation) => ({
    ...reservation,
    vehicleName: vehicleById.get(reservation.vehicleId).name,
    category: vehicleById.get(reservation.vehicleId).category,
  }));

  return {
    vehicles,
    reservations,
    payments: reservations
      .filter((reservation) => ["Active Rental", "Completed"].includes(reservation.status))
      .map((reservation, index) => ({
        id: `PAY-${3101 + index}`,
        bookingId: reservation.id,
        customer: reservation.customer,
        type: index === 0 ? "Security deposit" : "Rental payment",
        amount: index === 0 ? reservation.amount + 40 : reservation.amount,
        date: reservation.startDate,
        status: index === 0 ? "Pending" : "Paid",
      })),
    staff: [
      { id: "ST-1001", name: "Alex Morgan", email: "alex.morgan@example.test", phone: "+855 12 000 100", role: "Manager", status: "Active", activity: "Today" },
      { id: "ST-1002", name: "Jamie Lee", email: "jamie.lee@example.test", phone: "+855 12 000 101", role: "Staff", status: "Active", activity: "Yesterday" },
    ],
    profile: {
      name: "Alex Morgan",
      email: "manager.demo@ridewise.test",
      phone: "+855 12 000 100",
      photo: "",
    },
    policies: {
      dailyRate: 18,
      securityDeposit: 60,
      additionalCharges: "Late return: $5 per hour. Cleaning fee applies when needed.",
      returnPolicy: "Return the vehicle to the pickup location with the agreed fuel or charge level.",
      damagePolicy: "Record existing damage at pickup. Report new damage before returning the vehicle.",
    },
  };
}
