import { describe, expect, it } from "vitest";
import { Schema, Types, model } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { diffRecords, saveContext, type SaveStore } from "../plugins/trackChanges";

/** Every school model gets the tracker through tenantScope; a model of this test alone shows what it notes. */
const probeSchema = new Schema({ name: String, mobile: String, nameKey: String, address: { city: String }, tags: [String] }, { timestamps: true });
probeSchema.plugin(tenantScope);
const Probe = model("HistoryProbe", probeSchema);

const school = new Types.ObjectId();
const during = async (work: () => Promise<unknown>) => {
  const store: SaveStore = { open: true, changes: [], looked: 0 };
  await saveContext.run(store, async () => {
    await work();
  });
  return store.changes.map(({ key, from, to }) => ({ key, from, to }));
};
const add = () => Probe.create({ tenantId: school, name: "Ravi", mobile: "9876500001", nameKey: "ravi", address: { city: "Bhopal" }, tags: ["a"] });

describe("trackChanges: before and after of every school record a save changes", () => {
  it("doc.save(): only what changed, without times and lower-cased copies", async () => {
    const { _id } = await add();
    const changes = await during(async () => {
      const doc = await Probe.findOne({ tenantId: school, _id });
      doc!.set({ name: "Ravi Kumar", nameKey: "ravi kumar", "address.city": "Indore" });
      await doc!.save();
    });
    expect(changes).toHaveLength(2);
    expect(changes).toEqual(expect.arrayContaining([
      { key: "name", from: "Ravi", to: "Ravi Kumar" },
      { key: "address › city", from: "Bhopal", to: "Indore" },
    ]));
  });

  it("updateOne and updateMany: read before and after", async () => {
    const a = await add();
    await add();
    const one = await during(() => Probe.updateOne({ tenantId: school, _id: a._id }, { $set: { mobile: "9876500002" } }));
    expect(one).toEqual([{ key: "mobile", from: "9876500001", to: "9876500002" }]);
    const many = await during(() => Probe.updateMany({ tenantId: school }, { $set: { tags: ["a", "b"] } }));
    expect(many).toEqual([
      { key: "tags", from: ["a"], to: ["a", "b"] },
      { key: "tags", from: ["a"], to: ["a", "b"] },
    ]);
  });

  it("outside a save request nothing is noted, and a closed request notes nothing more", async () => {
    const { _id } = await add();
    await Probe.updateOne({ tenantId: school, _id }, { $set: { name: "X" } });
    const store: SaveStore = { open: false, changes: [], looked: 0 };
    await saveContext.run(store, async () => {
      await Probe.updateOne({ tenantId: school, _id }, { $set: { name: "Y" } });
    });
    expect(store.changes).toEqual([]);
  });

  it("diffRecords: emptied and never-set read the same; lists of objects item by item", () => {
    expect(diffRecords("M", "1", { note: "" }, { note: null })).toEqual([]);
    expect(diffRecords("M", "1", { people: [{ n: "A" }] }, { people: [{ n: "B" }] }).map((c) => [c.key, c.from, c.to])).toEqual([["people › 1 › n", "A", "B"]]);
  });
});
