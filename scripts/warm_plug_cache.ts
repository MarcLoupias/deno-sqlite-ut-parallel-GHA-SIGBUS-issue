/** One-process @db/sqlite load before parallel tests (avoids plug cache races). */
import { Database } from "@db/sqlite";

const db = new Database(":memory:");
db.close();
