import { demoVehicles } from "./vehicles.js";

function dateOffset(offset) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function createStaffDemoData() {
  const vehicles = [
    ...demoVehicles.map((vehicle) => ({
      ...vehicle,
      status: {
        "city-motorcycle": "Rented",
        "electric-motorcycle": "Rented",
        "city-bicycle": "Available",
        "electric-bicycle": "Damaged",
        "urban-electric-motorcycle": "Unavailable",
      }[vehicle.id] ?? "Available",
    })),
    {
      id: "park-bicycle",
      name: "Parkside Bicycle",
      category: "bicycle",
      categoryLabel: "Bicycle",
      description: "Demo fleet listing.",
      pricePerDay: 7,
      availability: "available",
      status: "Maintenance",
      image: "https://images.unsplash.com/photo-1507035895480-2b3156c31fc8?auto=format&fit=crop&w=900&q=82",
    },
  ];
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const bookings = [
    {
      id: "BK-2104",
      customer: { name: "Dara Vann", email: "dara@example.test", phone: "+855 12 000 104" },
      vehicleId: "city-bicycle",
      startDate: dateOffset(1),
      returnDate: dateOffset(3),
      pickupTime: "09:30",
      status: "Pending",
      pickupLocation: "Central Phnom Penh",
    },
    {
      id: "BK-2105",
      customer: { name: "Mina Sok", email: "mina@example.test", phone: "+855 12 000 105" },
      vehicleId: "electric-motorcycle",
      startDate: dateOffset(0),
      returnDate: dateOffset(2),
      pickupTime: "10:00",
      status: "Confirmed",
      pickupLocation: "Central Phnom Penh",
    },
    {
      id: "BK-2106",
      customer: { name: "Sokha Chann", email: "sokha@example.test", phone: "+855 12 000 106" },
      vehicleId: "city-motorcycle",
      startDate: dateOffset(-1),
      returnDate: dateOffset(0),
      pickupTime: "08:30",
      returnTime: "16:00",
      status: "Active Rental",
      pickupLocation: "Central Phnom Penh",
    },
    {
      id: "BK-2107",
      customer: { name: "Veasna Lim", email: "veasna@example.test", phone: "+855 12 000 107" },
      vehicleId: "park-bicycle",
      startDate: dateOffset(2),
      returnDate: dateOffset(4),
      pickupTime: "13:00",
      status: "Confirmed",
      pickupLocation: "Central Phnom Penh",
    },
    {
      id: "BK-2102",
      customer: { name: "Nita Khem", email: "nita@example.test", phone: "+855 12 000 102" },
      vehicleId: "electric-bicycle",
      startDate: dateOffset(-6),
      returnDate: dateOffset(-4),
      pickupTime: "11:00",
      status: "Completed",
      pickupLocation: "Central Phnom Penh",
    },
  ].map((booking) => ({
    ...booking,
    vehicleName: vehicleById.get(booking.vehicleId).name,
    categoryLabel: vehicleById.get(booking.vehicleId).categoryLabel,
  }));

  return {
    bookings,
    vehicles,
    damageReports: [
      {
        id: "DR-301",
        vehicleId: "electric-bicycle",
        bookingId: "BK-2102",
        description: "Demo report: a scuff was noted on the rear frame.",
        repairStatus: "In progress",
        createdAt: dateOffset(-3),
        photoNames: [],
      },
    ],
    profile: {
      name: "Alex Morgan",
      email: "alex.morgan@example.test",
      phone: "+855 12 000 100",
    },
  };
}
