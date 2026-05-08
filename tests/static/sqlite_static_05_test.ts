import { Database } from "@db/sqlite";

Deno.test({
  name: "sqlite static repro file 05",
  sanitizeResources: false,
}, () => {
  const db = new Database(":memory:");
  const row = db.prepare("SELECT 1 AS v").get() as { v: number };
  if (row.v !== 1) throw new Error("unexpected row");
  db.close();
});
