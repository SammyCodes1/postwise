import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

// Minimal stand-in for the bits of Supabase our migrations rely on
// (auth schema, auth.uid(), the API roles and default grants).
const SUPABASE_SHIM = `
create schema if not exists auth;
create schema if not exists extensions;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

// Storage and pg_cron migrations need real Supabase services; skip them here.
const SKIP = [/_storage\.sql$/, /_scheduler_cron\.sql$/];

export async function createTestDb() {
  const db = await PGlite.create({ extensions: { vector } });
  await db.exec(SUPABASE_SHIM);
  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && !SKIP.some((r) => r.test(f))).sort();
  for (const f of files) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec("grant all on all tables in schema public to service_role;");
  return db;
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

export async function createUser(db: TestDb, id: string, email: string) {
  await db.query("reset role");
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    id,
    email,
    JSON.stringify({ name: email.split("@")[0] }),
  ]);
}

/** Run queries as a signed-in user (role authenticated, auth.uid() = userId). */
export async function asUser<T>(db: TestDb, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.query(userId ? "set role authenticated" : "set role anon");
  try {
    return await fn();
  } finally {
    await db.query("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

/** Run queries as the server (service_role bypasses RLS). */
export async function asService<T>(db: TestDb, fn: () => Promise<T>): Promise<T> {
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  await db.query("set role service_role");
  try {
    return await fn();
  } finally {
    await db.query("reset role");
  }
}
