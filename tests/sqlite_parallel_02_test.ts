Deno.test({
  name: "sqlite parallel repro file 02",
  sanitizeResources: false,
}, async () => {
  const mod = await import("@db/sqlite");
  const db = new mod.Database(":memory:");
  db.prepare("SELECT 1").value();
  db.close();
});
