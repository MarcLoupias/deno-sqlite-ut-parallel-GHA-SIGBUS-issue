import { Database } from "@db/sqlite";

Deno.test({
  name: "sqlite static repro file 03",
  sanitizeResources: false,
}, () => {
  const db = new Database(":memory:");
  db.prepare("SELECT 1 AS one").value<[number]>();
  db.close();
});
