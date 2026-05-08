import { Database } from "@db/sqlite";

Deno.test({
  name: "sqlite static repro file 01",
  sanitizeResources: false,
}, () => {
  const db = new Database(":memory:");
  db.prepare("SELECT 1 AS x").value<[number]>();
  db.close();
});
