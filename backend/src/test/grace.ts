import mongoose from "mongoose";

/**
 * The 15 minutes in which who gave something changes it on their own are over (docs/requests.md): everything in the test database was given 16
 * minutes ago. Written past Mongoose, since `createdAt` is not changed through it.
 */
export async function graceOver(): Promise<void> {
  const then = new Date(Date.now() - 16 * 60_000);
  const of = (collection: string) => mongoose.connection.collection(collection);
  const isDate = { $type: "date" as const };
  await Promise.all([
    ...["studentfiles", "persondocuments", "diaryfiles", "exammarks"].map((c) => of(c).updateMany({}, { $set: { createdAt: then } })),
    of("diaryentries").updateMany({ taughtAt: isDate }, { $set: { taughtAt: then } }),
    of("diaryentries").updateMany({ homeworkAt: isDate }, { $set: { homeworkAt: then } }),
    of("classtests").updateMany({ "marks.0": { $exists: true } }, { $set: { "marks.$[].givenAt": then } }),
    of("examchapters").updateMany({ givenAt: isDate }, { $set: { givenAt: then } }),
  ]);
}
