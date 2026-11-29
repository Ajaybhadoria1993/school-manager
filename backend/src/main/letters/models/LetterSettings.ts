import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { LETTER_KINDS, MAX_LETTER_BODY, MAX_TEMPLATE_NAME, type LetterKind } from "../constants";

/** A wording the school wrote: its own (its key is an id), or its change of a ready one (the ready one's key). */
export interface ILetterTemplate {
  key: string;
  kind: LetterKind;
  name: string;
  body: string;
}

/**
 * The school's letter wordings (Settings > Letter templates), one per school, made on the first change; until then the school has the ready ones
 * (letters/constants.ts) with the first of each kind selected. The same every session.
 */
export interface ILetterSettings {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  templates: ILetterTemplate[];
  /** The wording used for each kind; null = the first ready one. */
  selected: { joining: string | null; experience: string | null };
  /** Counts the changes: a save made on an older count is refused, so two people never overwrite each other. */
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const templateSchema = new Schema<ILetterTemplate>(
  {
    key: { type: String, required: true },
    kind: { type: String, enum: LETTER_KINDS, required: true },
    name: { type: String, required: true, trim: true, maxlength: MAX_TEMPLATE_NAME },
    body: { type: String, required: true, maxlength: MAX_LETTER_BODY },
  },
  { _id: false }
);

const letterSettingsSchema = new Schema<ILetterSettings>(
  {
    templates: { type: [templateSchema], default: [] },
    selected: {
      joining: { type: String, default: null },
      experience: { type: String, default: null },
    },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true }
);

letterSettingsSchema.plugin(tenantScope);
letterSettingsSchema.index({ tenantId: 1 }, { unique: true, name: "one_letter_settings_per_school" });

export const LetterSettings = model<ILetterSettings>("LetterSettings", letterSettingsSchema);
