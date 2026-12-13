import { defineConfig } from "drizzle-kit";

// "drizzle-kit generate" works without a database; "push"/"migrate" need DATABASE_URL.
const url = process.env.DATABASE_URL ?? "";
if (!url && !process.argv.includes("generate")) {
  throw new Error("DATABASE_URL is not set – provision a Postgres database first.");
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  dbCredentials: { url },
});
