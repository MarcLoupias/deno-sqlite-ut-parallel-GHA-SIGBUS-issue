Deno.test({
  name: "sqlite parallel repro file 05",
  sanitizeResources: false,
}, async () => {
  const { Database } = await import("@db/sqlite");
  const db = new Database(":memory:");
  const row = db.prepare("SELECT 1 AS v").get() as { v: number };
  if (row.v !== 1) throw new Error("unexpected row");
  db.close();
});
