import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { LETTER_KINDS, MAX_OWN_TEMPLATES, PLACEHOLDERS, READY_TEMPLATES, type LetterKind } from "../constants";
import { LetterSettings, type ILetterTemplate } from "../models/LetterSettings";
import { unknownWords, type AddTemplateInput, type ChangeTemplateInput } from "../schemas/letters.schemas";

export interface TemplateDto extends ILetterTemplate {
  /** One of the wordings every school starts with. */
  ready: boolean;
  /** A ready one the school rewrote (removing it brings the ready wording back). */
  changed: boolean;
  /** The one the Letters page uses for its kind. */
  selected: boolean;
}
export interface TemplatesDto {
  templates: TemplateDto[];
  /** The words in curly brackets each kind may use. */
  placeholders: Record<LetterKind, readonly string[]>;
}
export type SelectedTemplates = Record<LetterKind, { key: string; name: string; body: string }>;

/** What the school keeps: its own wordings and changes, and which it chose. */
interface Kept {
  templates: ILetterTemplate[];
  selected: Record<LetterKind, string | null>;
}

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const NOT_FOUND = () => ApiError.notFound("That template is not there.", "TEMPLATE_NOT_FOUND");
const BUSY = () => ApiError.conflict("Someone saved at the same moment. Please try again.", "TEMPLATES_BUSY");
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const isReady = (key: string) => READY_TEMPLATES.some((t) => t.key === key);

/** Every wording of the school, kind by kind: the ready ones (as the school rewrote them), then its own, in the order they were added. */
function viewOf(kept: Kept): TemplateDto[] {
  return LETTER_KINDS.flatMap((kind) => {
    const ready = READY_TEMPLATES.filter((t) => t.kind === kind).map((t) => {
      const changed = kept.templates.find((c) => c.key === t.key);
      return { key: t.key, kind, name: changed?.name ?? t.name, body: changed?.body ?? t.body, ready: true, changed: !!changed };
    });
    const own = kept.templates.filter((t) => t.kind === kind && !isReady(t.key)).map((t) => ({ key: t.key, kind, name: t.name, body: t.body, ready: false, changed: false }));
    const all = [...ready, ...own];
    const chosen = all.some((t) => t.key === kept.selected[kind]) ? kept.selected[kind] : all[0].key;
    return all.map((t) => ({ ...t, selected: t.key === chosen }));
  });
}

/** The school's letter wordings (Settings > Letter templates). */
export class LetterTemplateService {
  private static async kept(school: Types.ObjectId): Promise<Kept & { revision: number | null }> {
    const saved = await LetterSettings.findOne({ tenantId: school }).lean();
    return {
      templates: (saved?.templates ?? []).map((t) => ({ key: t.key, kind: t.kind, name: t.name, body: t.body })),
      selected: { joining: saved?.selected?.joining ?? null, experience: saved?.selected?.experience ?? null },
      revision: saved ? saved.revision : null,
    };
  }

  static async get(tenantId: string): Promise<TemplatesDto> {
    return { templates: viewOf(await LetterTemplateService.kept(asId(tenantId))), placeholders: PLACEHOLDERS };
  }

  /** The wording of each kind a new letter starts from. */
  static async selected(tenantId: string): Promise<SelectedTemplates> {
    const all = viewOf(await LetterTemplateService.kept(asId(tenantId)));
    const pick = (kind: LetterKind) => {
      const t = all.find((x) => x.kind === kind && x.selected)!;
      return { key: t.key, name: t.name, body: t.body };
    };
    return { joining: pick("joining"), experience: pick("experience") };
  }

  static async exists(tenantId: string, key: string): Promise<void> {
    if (!viewOf(await LetterTemplateService.kept(asId(tenantId))).some((t) => t.key === key)) throw NOT_FOUND();
  }

  /** Reads what the school keeps, changes it and saves it, only if nobody saved in between (then it reads again). */
  private static async change(tenantId: string, make: (kept: Kept, all: TemplateDto[]) => Kept): Promise<TemplatesDto> {
    const school = asId(tenantId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const { revision, ...kept } = await LetterTemplateService.kept(school);
      const next = make(kept, viewOf(kept));
      try {
        if (revision === null) {
          await LetterSettings.create({ tenantId: school, ...next, revision: 1 });
          return LetterTemplateService.get(tenantId);
        }
        const saved = await LetterSettings.updateOne({ tenantId: school, revision }, { $set: { templates: next.templates, selected: next.selected }, $inc: { revision: 1 } }, { runValidators: true });
        if (saved.matchedCount === 1) return LetterTemplateService.get(tenantId);
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    throw BUSY();
  }

  private static assertNameFree(all: TemplateDto[], kind: LetterKind, name: string, exceptKey: string | null) {
    if (all.some((t) => t.kind === kind && t.key !== exceptKey && nameKey(t.name) === nameKey(name))) {
      throw ApiError.conflict("Another template already has this name.", "TEMPLATE_NAME_EXISTS", [{ path: "name", message: "Another template already has this name" }]);
    }
  }

  static add(tenantId: string, input: AddTemplateInput): Promise<TemplatesDto> {
    return LetterTemplateService.change(tenantId, (kept, all) => {
      LetterTemplateService.assertNameFree(all, input.kind, input.name, null);
      if (all.filter((t) => t.kind === input.kind && !t.ready).length >= MAX_OWN_TEMPLATES) {
        throw ApiError.conflict(`A school keeps up to ${MAX_OWN_TEMPLATES} templates of its own for one kind of letter. Remove one first.`, "TEMPLATE_LIMIT");
      }
      return { ...kept, templates: [...kept.templates, { key: new Types.ObjectId().toString(), kind: input.kind, name: input.name, body: input.body }] };
    });
  }

  static rewrite(tenantId: string, key: string, input: ChangeTemplateInput): Promise<TemplatesDto> {
    return LetterTemplateService.change(tenantId, (kept, all) => {
      const found = all.find((t) => t.key === key);
      if (!found) throw NOT_FOUND();
      const problem = unknownWords(found.kind, input.body);
      if (problem) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "body", message: problem }]);
      LetterTemplateService.assertNameFree(all, found.kind, input.name, key);
      const row = { key, kind: found.kind, name: input.name, body: input.body };
      const there = kept.templates.some((t) => t.key === key);
      return { ...kept, templates: there ? kept.templates.map((t) => (t.key === key ? row : t)) : [...kept.templates, row] };
    });
  }

  static select(tenantId: string, key: string): Promise<TemplatesDto> {
    return LetterTemplateService.change(tenantId, (kept, all) => {
      const found = all.find((t) => t.key === key);
      if (!found) throw NOT_FOUND();
      return { ...kept, selected: { ...kept.selected, [found.kind]: key } };
    });
  }

  /** One of the school's own is removed; a ready one goes back to its ready wording. */
  static remove(tenantId: string, key: string): Promise<TemplatesDto> {
    return LetterTemplateService.change(tenantId, (kept, all) => {
      const found = all.find((t) => t.key === key);
      if (!found) throw NOT_FOUND();
      const templates = kept.templates.filter((t) => t.key !== key);
      const selected = !found.ready && kept.selected[found.kind] === key ? { ...kept.selected, [found.kind]: null } : kept.selected;
      return { templates, selected };
    });
  }
}
