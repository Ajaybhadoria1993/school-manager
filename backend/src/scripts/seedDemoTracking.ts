/**
 * DEMO only, for a developer's own computer: a school "Demo Tracking School" with its admin login, two buses with drivers and routes, and
 * made-up movement sent to the running local server, so Transport > Live tracking has something to show (one bus goes over its limit).
 * Safe to run again. It refuses to run against anything but a local database.
 *
 *   npm run dev            (in another terminal)
 *   npx tsx src/scripts/seedDemoTracking.ts        (drives for 40 minutes; Ctrl+C stops it)
 */
import { connectDB } from "../config/db";
import { env } from "../config/env";
import { createTenant } from "../main/tenants/services/tenantFactory";
import { Tenant } from "../main/tenants/models/Tenant";
import { TrackingService } from "../main/transport/services/tracking.service";
import { TransportService } from "../main/transport/services/transport.service";
import { Vehicle } from "../main/transport/models/Vehicle";
import { User } from "../main/users/models/User";
import { hashPassword } from "../utils/authUtils";

const SCHOOL = "Demo Tracking School";
const ADMIN = { email: "demo.tracking@example.com", password: "Demo@Track1" };
const BUSES = [
  { number: "Demo Bus 5", plate: "MP09 ZZ 0005", driver: "Demo Driver Ramesh", mobile: "9000000005", centre: [22.7196, 75.8577], speeds: [22, 28, 34, 46, 54, 58, 56, 52, 44, 32, 24, 18] },
  { number: "Demo Bus 2", plate: "MP09 ZZ 0002", driver: "Demo Driver Suresh", mobile: "9000000002", centre: [22.7255, 75.8655], speeds: [18, 22, 26, 30, 33, 36, 34, 28, 24, 20] },
];
const EVERY_SECONDS = 4;
const RADIUS_M = 450;
const DRIVE_MINUTES = 40;

async function demoSchool(): Promise<string> {
  const known = await User.findOne({ email: ADMIN.email }).select("tenantId").lean();
  if (known?.tenantId) return known.tenantId.toString();
  const tenant = (await Tenant.findOne({ name: SCHOOL })) ?? (await createTenant({ name: SCHOOL, contactEmail: ADMIN.email, approvalStatus: "approved", source: "invite" }));
  await User.create({ name: "Demo Admin", email: ADMIN.email, passwordHash: await hashPassword(ADMIN.password), role: "school_admin", tenantId: tenant._id });
  return tenant._id.toString();
}

async function demoBus(tenantId: string, bus: (typeof BUSES)[number]): Promise<string> {
  const known = await Vehicle.findOne({ tenantId, number: bus.number }).select("_id").lean();
  if (known) return known._id.toString();
  const vehicle = await TransportService.createVehicle(tenantId, { number: bus.number, registrationNumber: bus.plate, type: "bus", seats: 40, model: null, insuranceExpiry: null, fitnessExpiry: null, pollutionExpiry: null, permitExpiry: null, notes: "Demo" } as never);
  const driver = await TransportService.createCrew(tenantId, { name: bus.driver, role: "driver", mobile: bus.mobile, emergencyMobile: null, licenseNumber: null, licenseExpiry: null, address: null, joiningDate: null, notes: "Demo" } as never);
  await TransportService.createRoute(tenantId, { name: `${bus.number} route`, vehicleId: vehicle.id, driverId: driver.id, attendantId: null, morningStart: null, afternoonStart: null, notes: "Demo", stops: [{ name: "Demo stop", pickupTime: null, dropTime: null, fee: null }] } as never);
  return vehicle.id;
}

async function main() {
  if (env.isProduction || !/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.mongodbUri)) throw new Error("Demo data is for a local database only");
  await connectDB();
  const tenantId = await demoSchool();

  const running = [];
  for (const bus of BUSES) {
    const { key } = await TrackingService.issueKey(tenantId, await demoBus(tenantId, bus));
    running.push({ ...bus, key, step: 0, angle: 0 });
  }

  const api = `http://localhost:${env.port}/api/v1/transport/tracking/ping`;
  for (let turn = 0; turn < (DRIVE_MINUTES * 60) / EVERY_SECONDS; turn++) {
    for (const bus of running) {
      const speed = bus.speeds[bus.step++ % bus.speeds.length]!;
      bus.angle += ((speed / 3.6) * EVERY_SECONDS) / RADIUS_M;
      const lat = bus.centre[0]! + (RADIUS_M / 111_320) * Math.cos(bus.angle);
      const lng = bus.centre[1]! + (RADIUS_M / (111_320 * Math.cos((bus.centre[0]! * Math.PI) / 180))) * Math.sin(bus.angle);
      const heading = Math.round((bus.angle * 180) / Math.PI + 90) % 360;
      const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json", "X-Tracking-Link": bus.key }, body: JSON.stringify({ lat, lng, speedKmph: speed, heading, accuracy: 8 }) });
      if (!res.ok) console.log(bus.number, "not taken:", res.status);
    }
    if (turn === 1) console.log("MOVING");
    await new Promise((r) => setTimeout(r, EVERY_SECONDS * 1000));
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
