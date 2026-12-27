// Generates deterministic driver profiles for the 1,000 live cars, plus
// self-reported destinations for the drivers who entered one. Every platform
// reads the same drivers.json so the details match on web, Android and iOS.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SEED = 20261228;
const CAR_COUNT = 1000;

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  "Maya", "Daniel", "Sofia", "Liam", "Aisha", "Mateo", "Priya", "Noah", "Elena", "Kenji",
  "Amara", "Lucas", "Zara", "Omar", "Nina", "Ethan", "Leila", "Marco", "Hana", "Diego",
  "Grace", "Ravi", "Chloe", "Samuel", "Yuki", "Andre", "Fatima", "Jonas", "Tara", "Miguel",
  "Imani", "Felix", "Rosa", "Arjun", "Lena", "Theo", "Noor", "Caleb", "Mei", "Hugo",
];
const LAST_NAMES = [
  "Chen", "Alvarez", "Patel", "Nguyen", "Okafor", "Silva", "Kim", "Rossi", "Haddad", "Tanaka",
  "Williams", "Garcia", "Mensah", "Khan", "Novak", "Lopez", "Sato", "Bauer", "Costa", "Ibrahim",
  "Park", "Martinez", "Singh", "Dubois", "Cohen", "Reyes", "Watanabe", "Murphy", "Osei", "Fischer",
  "Delgado", "Bianchi", "Shah", "Andersen", "Moreau", "Bennett", "Kowalski", "Flores", "Suzuki", "Adeyemi",
];
const VEHICLES = [
  "Silver Toyota Prius", "White Honda Civic", "Blue Ford Escape", "Black Tesla Model 3",
  "Red Mazda 3", "Gray Subaru Outback", "White Chevrolet Bolt", "Green Kia Niro",
  "Black Lexus ES", "Orange Mini Cooper", "Blue Nissan Leaf", "White Volkswagen ID.4",
  "Yellow Ford Mustang Mach-E", "Gray BMW i3", "Red Hyundai Ioniq", "Black Audi Q4",
];
const COLORS = ["Silver", "White", "Blue", "Black", "Red", "Gray", "Green", "Orange"];

// Real places in downtown San Francisco inside the shared road network bounds.
const DESTINATIONS = [
  { name: "Ferry Building", address: "1 Ferry Building, San Francisco", lng: -122.3937, lat: 37.7955 },
  { name: "Union Square", address: "333 Post St, San Francisco", lng: -122.4075, lat: 37.7879 },
  { name: "Salesforce Tower", address: "415 Mission St, San Francisco", lng: -122.3965, lat: 37.7897 },
  { name: "Transamerica Pyramid", address: "600 Montgomery St, San Francisco", lng: -122.4027, lat: 37.7952 },
  { name: "San Francisco City Hall", address: "1 Dr Carlton B Goodlett Pl, San Francisco", lng: -122.4194, lat: 37.7793 },
  { name: "Moscone Center", address: "747 Howard St, San Francisco", lng: -122.4014, lat: 37.7842 },
  { name: "Oracle Park", address: "24 Willie Mays Plaza, San Francisco", lng: -122.3905, lat: 37.7784 },
  { name: "Coit Tower", address: "1 Telegraph Hill Blvd, San Francisco", lng: -122.4058, lat: 37.8024 },
  { name: "Japantown Peace Plaza", address: "1610 Geary Blvd, San Francisco", lng: -122.4298, lat: 37.7854 },
  { name: "Hayes Valley", address: "300 Hayes St, San Francisco", lng: -122.4227, lat: 37.7766 },
  { name: "Caltrain Station", address: "700 4th St, San Francisco", lng: -122.3966, lat: 37.7764 },
  { name: "Chinatown Dragon Gate", address: "Grant Ave & Bush St, San Francisco", lng: -122.4053, lat: 37.7906 },
  { name: "Washington Square", address: "666 Filbert St, San Francisco", lng: -122.4104, lat: 37.8008 },
  { name: "South Park", address: "2 South Park St, San Francisco", lng: -122.3934, lat: 37.7824 },
  { name: "Embarcadero Center", address: "4 Embarcadero Center, San Francisco", lng: -122.3964, lat: 37.7950 },
  { name: "Asian Art Museum", address: "200 Larkin St, San Francisco", lng: -122.4161, lat: 37.7802 },
  { name: "Mission District", address: "3300 16th St, San Francisco", lng: -122.4220, lat: 37.7650 },
  { name: "Rincon Hill", address: "425 1st St, San Francisco", lng: -122.3925, lat: 37.7855 },
  { name: "Yerba Buena Gardens", address: "750 Howard St, San Francisco", lng: -122.4025, lat: 37.7850 },
  { name: "North Beach", address: "Columbus Ave & Broadway, San Francisco", lng: -122.4064, lat: 37.7982 },
];

const random = mulberry32(SEED);
const usedNames = new Set();
function driverName(index) {
  for (let attempt = 0; attempt < FIRST_NAMES.length * LAST_NAMES.length; attempt += 1) {
    const first = FIRST_NAMES[(index + attempt) % FIRST_NAMES.length];
    const last = LAST_NAMES[(index * 7 + Math.floor(index / LAST_NAMES.length) + attempt * 3) % LAST_NAMES.length];
    const name = `${first} ${last}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  return `Driver ${index + 1}`;
}

const drivers = [];
let withDestination = 0;
for (let index = 0; index < CAR_COUNT; index += 1) {
  const hasDestination = index === 0 || random() < 0.38;
  random(); // keep the rating draw independent of the destination share
  const destination = hasDestination ? DESTINATIONS[Math.floor(random() * DESTINATIONS.length)] : null;
  const rating = Math.round((4.5 + random() * 0.5) * 100) / 100;
  const trips = 120 + Math.floor(random() * 2400);
  const color = COLORS[Math.floor(random() * COLORS.length)];
  const vehicleBase = VEHICLES[Math.floor(random() * VEHICLES.length)];
  const vehicle = vehicleBase.replace(/^\S+/, color);
  if (destination) withDestination += 1;
  drivers.push({
    carId: `car-${String(index + 1).padStart(4, "0")}`,
    name: driverName(index),
    vehicle,
    rating,
    trips,
    destination,
  });
}

const out = {
  version: 1,
  city: "San Francisco",
  note: "Deterministic driver profiles for the Foodienod live cars. A destination is a place the driver typed in themselves; null means no destination was reported.",
  destinationCount: withDestination,
  drivers,
};

const file = join(dirname(fileURLToPath(import.meta.url)), "drivers.json");
writeFileSync(file, JSON.stringify(out));
console.log(
  `drivers=${drivers.length} withDestination=${withDestination} bytes=${JSON.stringify(out).length} first=${JSON.stringify(drivers[0])}`,
);
