import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** One field of one record as it was and as it became ("Student", "firstName", "Neha", "Nehal"). */
export interface ChangeDiff {
  model: string;
  key: string;
  from: string | null;
  to: string | null;
}

export interface ChangeField {
  key: string;
  /** What it was set to, as text; null when it was emptied. */
  value: string | null;
}

/**
 * One save of a school's person (docs/history.md): who (their name and role AS THEY WERE then), when, which module, what it was in words,
 * the records it touched and the values sent. Written by the recordHistory middleware after the save answered, never changed, never deleted.
 * Year-free on purpose: the trail must outlive every session (see YEAR_FREE_MODELS).
 */
export interface IChangeLog {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  at: Date;
  by: { userId: Types.ObjectId; name: string; role: string; roleLabel: string | null };
  method: string;
  path: string;
  area: string;
  did: string;
  detail: string | null;
  link: string | null;
  recordIds: Types.ObjectId[];
  fields: ChangeField[];
  /** Before and after, field by field (trackChanges): empty for a new record, whose values are in fields. */
  changes: ChangeDiff[];
}

const fieldSchema = new Schema<ChangeField>({ key: { type: String, required: true }, value: { type: String, default: null } }, { _id: false });

const diffSchema = new Schema<ChangeDiff>(
  { model: { type: String, required: true }, key: { type: String, required: true }, from: { type: String, default: null }, to: { type: String, default: null } },
  { _id: false }
);

const changeLogSchema = new Schema<IChangeLog>({
  at: { type: Date, required: true, immutable: true },
  by: {
    type: new Schema(
      { userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true }, role: { type: String, required: true }, roleLabel: { type: String, default: null } },
      { _id: false }
    ),
    required: true,
  },
  method: { type: String, required: true },
  path: { type: String, required: true },
  area: { type: String, required: true },
  did: { type: String, required: true },
  detail: { type: String, default: null },
  link: { type: String, default: null },
  recordIds: { type: [Schema.Types.ObjectId], default: [] },
  fields: { type: [fieldSchema], default: [] },
  changes: { type: [diffSchema], default: [] },
});

changeLogSchema.plugin(tenantScope);
changeLogSchema.index({ tenantId: 1, _id: -1 });
changeLogSchema.index({ tenantId: 1, area: 1, _id: -1 });
changeLogSchema.index({ tenantId: 1, recordIds: 1, _id: -1 });

export const ChangeLog = model<IChangeLog>("ChangeLog", changeLogSchema);
