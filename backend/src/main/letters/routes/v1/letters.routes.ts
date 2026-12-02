import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { yearView } from "../../../../middleware/yearView";
import { validate } from "../../../../middleware/validate";
import { addTemplate, cancelLetter, changeTemplate, createLetter, getLetter, getMine, getTemplates, letterExists, listMine, listPeople, personExists, removeTemplate, selectTemplate, templateExists } from "../../controllers/letters.controller";
import { addTemplateSchema, cancelLetterSchema, changeTemplateSchema, createLetterSchema, idParamSchema, personParamSchema, templateParamSchema } from "../../schemas/letters.schemas";

/**
 * `/api/v1/letters` (docs/letters.md): the joining and experience letters of teachers and staff. Seeing them is `letters.view`, making and cancelling
 * them and changing the wording is `letters.manage` (the school admin and the principal always). A person's own letters (`/me`) need no permission.
 * While a year that is over is open nothing is changed (letters are not of one year to read: a letter given earlier is always there).
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("letters.view");
const manage = requireSchoolPermission("letters.manage");

// The signed-in person's own letters (before ":id" so "me" is not read as an id).
router.get("/me", listMine);
router.get("/me/:id", validate(idParamSchema, "params"), getMine);

router.get("/templates", see, getTemplates);
router.post("/templates", manage, validate(addTemplateSchema), addTemplate);
router.put("/templates/:key/select", manage, validate(templateParamSchema, "params"), selectTemplate);
router.put("/templates/:key", manage, validate(templateParamSchema, "params"), templateExists, validate(changeTemplateSchema), changeTemplate);
router.delete("/templates/:key", manage, validate(templateParamSchema, "params"), removeTemplate);

router.get("/", see, listPeople);
router.post("/people/:type/:id", manage, validate(personParamSchema, "params"), personExists, validate(createLetterSchema), createLetter);
router.get("/:id", see, validate(idParamSchema, "params"), getLetter);
router.post("/:id/cancel", manage, validate(idParamSchema, "params"), letterExists, validate(cancelLetterSchema), cancelLetter);

export default router;
