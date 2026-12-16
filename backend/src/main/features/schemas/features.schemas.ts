import { z } from "zod";
import { FEATURE_KEYS } from "../catalog";

export const featuresSchema = z.object({ disabled: z.array(z.enum(FEATURE_KEYS)).max(FEATURE_KEYS.length) }).strict();
