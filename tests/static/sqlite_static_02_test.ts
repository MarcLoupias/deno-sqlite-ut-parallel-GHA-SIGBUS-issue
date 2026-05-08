import * as sql from "@db/sqlite";

Deno.test({
  name: "sqlite static repro file 02",
  sanitizeResources: false,
}, () => {
  const db = new sql.Database(":memory:");
  db.prepare("SELECT 1").value();
  db.close();
});
