/**
 * One-off, safe to run again (2026-12-15): a route no longer has a driver of its own; its driver is its vehicle's driver (`Vehicle.driverId`).
 *
 *   npm run migrate:route-drivers
 *
 * What it does: for each route that still has the old `driverId` and a vehicle, the vehicle gets that driver when it has none and the driver
 * is on no other vehicle (the same rule the app enforces). The old `driverId` field is then removed from every route. Routes whose driver
 * could not be moved are listed in the log, so the school can pick a driver for those vehicles on the Vehicles page.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { Vehicle } from "../main/transport/models/Vehicle";
import { TransportRoute } from "../main/transport/models/TransportRoute";
import { logger } from "../utils/logger";

async function main(): Promise<void> {
  await connectDB();
  // Straight on the collections: `driverId` is not in the route schema any more.
  const routes = await TransportRoute.collection.find({ driverId: { $ne: null, $exists: true }, vehicleId: { $ne: null } }).toArray();
  let moved = 0;
  const left: string[] = [];
  for (const r of routes) {
    const vehicle = await Vehicle.collection.findOne({ _id: r.vehicleId, tenantId: r.tenantId });
    const onAnother = await Vehicle.collection.findOne({ tenantId: r.tenantId, driverId: r.driverId });
    if (vehicle && !vehicle.driverId && !onAnother) {
      await Vehicle.collection.updateOne({ _id: vehicle._id }, { $set: { driverId: r.driverId } });
      moved += 1;
    } else if (!vehicle || String(vehicle.driverId) !== String(r.driverId)) left.push(String(r.name));
  }
  const cleaned = await TransportRoute.collection.updateMany({ driverId: { $exists: true } }, { $unset: { driverId: "" } });
  logger.info(`[migrate] vehicles given the driver of their route: ${moved}; routes cleaned: ${cleaned.modifiedCount}`);
  if (left.length > 0) logger.info(`[migrate] choose a driver on the Vehicles page for the vehicles of: ${left.join(", ")}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    logger.error("[migrate] failed", err);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
