Deno.test({
  name: "sqlite parallel repro file 03",
  sanitizeResources: false,
}, async () => {
  const { Database } = await import("@db/sqlite");
  const db = new Database(":memory:");
  db.prepare("SELECT 1 AS one").value<[number]>();
  db.close();
});
