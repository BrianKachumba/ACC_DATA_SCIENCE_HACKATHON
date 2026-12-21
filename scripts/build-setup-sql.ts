// Rebuilds supabase/setup.sql (every migration joined in order, for a one-paste fresh setup).
//   npm run db:setup-file
// tests/unit/db-guards.test.ts fails if setup.sql is out of date.
import { readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

export function buildSetupSql(dir = "supabase/migrations"): string {
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  const last = files[files.length - 1].slice(0, 4);
  const header =
    "-- HakiLens: complete database setup in ONE file.\n" +
    "-- Paste the whole file into Supabase > SQL Editor > New query and click Run once, on a fresh project.\n" +
    `-- It is supabase/migrations/0001 to ${last} joined together, in order.\n\n`;
  return header + files.map((f) => `-- ===== ${f} =====\n${readFileSync(join(dir, f), "utf8")}\n`).join("");
}

if (process.argv[1]?.endsWith("build-setup-sql.ts")) {
  writeFileSync("supabase/setup.sql", buildSetupSql());
  console.log("Wrote supabase/setup.sql");
}
