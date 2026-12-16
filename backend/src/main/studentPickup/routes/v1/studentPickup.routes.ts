import { refuseFilesWhenOff } from "../../../features/services/featureAccess.service";
import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requirePickupPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { pickupPhoto } from "../../middleware/pickupPhoto";
import {
  getPickupClasses,
  getPickupPhoto,
  getPickupRegister,
  getPickupStudents,
  pickupStudentExists,
  releaseStudent,
} from "../../controllers/studentPickup.controller";
import {
  pickupRegisterQuerySchema,
  pickupStudentsQuerySchema,
  releaseStudentSchema,
  studentPickupIdParamSchema,
} from "../../schemas/studentPickup.schemas";

const router = Router();
router.use(requireAuth);

// Admins/principals can read the register only; the assigned attendant gets the list and release action.
const readers = requirePickupPermission("pickup.view");
const releasers = requirePickupPermission("pickup.release");
const registerReaders = requirePickupPermission("pickup.register");

router.get("/classes", readers, getPickupClasses);
router.get("/students", readers, validate(pickupStudentsQuerySchema, "query"), getPickupStudents);
router.get("/register", registerReaders, validate(pickupRegisterQuerySchema, "query"), getPickupRegister);
router.get("/register/:id/photo", registerReaders, validate(studentPickupIdParamSchema, "params"), getPickupPhoto);
router.post("/students/:id/release", releasers, validate(studentPickupIdParamSchema, "params"), pickupStudentExists, pickupPhoto, refuseFilesWhenOff, validate(releaseStudentSchema), releaseStudent);

export default router;
