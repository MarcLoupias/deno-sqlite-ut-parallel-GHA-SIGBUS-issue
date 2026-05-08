import { Database } from "@db/sqlite";

Deno.test({
  name: "sqlite static repro file 04",
  sanitizeResources: false,
}, () => {
  const db = new Database(":memory:");
  db.prepare("SELECT 1").run();
  db.close();
});
