import { beforeAll, describe, expect, it } from "vitest";
import { asService, asUser, createTestDb, createUser, type TestDb } from "./harness";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let db: TestDb;

async function expectError(p: Promise<unknown>, re?: RegExp) {
  let err: unknown = null;
  try {
    await p;
  } catch (e) {
    err = e;
  }
  expect(err, "expected the query to fail").toBeTruthy();
  if (re) expect(String((err as Error).message)).toMatch(re);
}

async function makeReadyDraft(userId: string, body = "Shipped the v2 API in 2025.") {
  const { rows } = await asUser(db, userId, () =>
    db.query<{ id: string }>("insert into drafts (user_id, hook, body) values ($1, 'Hook', $2) returning id", [userId, body]),
  );
  const id = rows[0].id;
  await asService(db, () => db.query("update drafts set status = 'ready', factcheck_status = 'pass', profile_check = 'aligned', profile_check_reason = 'ok', profile_checked_at = now() where id = $1", [id]));
  return id;
}

beforeAll(async () => {
  db = await createTestDb();
  await createUser(db, A, "alice@example.com");
  await createUser(db, B, "bob@example.com");
}, 60_000);

describe("schema", () => {
  it("has RLS enabled on every public table", async () => {
    const { rows } = await db.query<{ tablename: string; rowsecurity: boolean }>(
      "select tablename, rowsecurity from pg_tables where schemaname = 'public'",
    );
    expect(rows.length).toBeGreaterThan(15);
    for (const r of rows) expect(r.rowsecurity, r.tablename).toBe(true);
  });

  it("every tenant table has a user_id column (except profiles/formats)", async () => {
    const { rows } = await db.query<{ table_name: string }>(
      `select t.table_name from information_schema.tables t
       where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
         and t.table_name not in ('profiles', 'formats')
         and not exists (select 1 from information_schema.columns c
                         where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'user_id')`,
    );
    expect(rows).toEqual([]);
  });

  it("creates a profile for each new auth user", async () => {
    const { rows } = await db.query<{ id: string; timezone: string; plan: string }>("select id, timezone, plan from profiles order by email");
    expect(rows.map((r) => r.id)).toEqual([A, B]);
    expect(rows[0].timezone).toBe("Africa/Lagos");
    expect(rows[0].plan).toBe("free");
  });

  it("seeds formats readable by anon", async () => {
    const { rows } = await asUser(db, null, () => db.query("select key from formats"));
    expect(rows.length).toBeGreaterThanOrEqual(7);
  });
});

describe("tenant isolation", () => {
  it("users only see their own profile", async () => {
    const { rows } = await asUser(db, A, () => db.query<{ id: string }>("select id from profiles"));
    expect(rows.map((r) => r.id)).toEqual([A]);
  });

  it("anon sees nothing and cannot write", async () => {
    await expectError(asUser(db, null, () => db.query("select id from profiles")), /permission denied/);
    await expectError(asUser(db, null, () => db.query("insert into pillars (user_id, name) values ($1, 'x')", [A])));
  });

  it("cannot insert rows for another user", async () => {
    await expectError(asUser(db, A, () => db.query("insert into pillars (user_id, name) values ($1, 'hijack')", [B])));
  });

  it("linkedin_profiles are owner-only", async () => {
    await asUser(db, A, () => db.query("insert into linkedin_profiles (user_id, headline, about) values ($1, 'Backend engineer', 'I build APIs')", [A]));
    const mine = await asUser(db, A, () => db.query("select headline from linkedin_profiles"));
    expect(mine.rows).toHaveLength(1);
    const theirs = await asUser(db, B, () => db.query("select headline from linkedin_profiles"));
    expect(theirs.rows).toHaveLength(0);
    await expectError(asUser(db, B, () => db.query("insert into linkedin_profiles (user_id, headline) values ($1, 'hijack')", [A])));
    const upd = await asUser(db, B, () => db.query("update linkedin_profiles set headline = 'hijack' where user_id = $1", [A]));
    expect(upd.affectedRows ?? 0).toBe(0);
    await expectError(asUser(db, null, () => db.query("select * from linkedin_profiles")), /permission denied/);
  });

  it("cannot read another user's drafts", async () => {
    await makeReadyDraft(B, "Bob's secret draft");
    const { rows } = await asUser(db, A, () => db.query("select id from drafts where body like 'Bob%'"));
    expect(rows).toEqual([]);
  });

  it("cannot attach facts to someone else's source", async () => {
    const { rows } = await asUser(db, B, () =>
      db.query<{ id: string }>("insert into sources (user_id, type, title) values ($1, 'manual', 'Bob brag') returning id", [B]),
    );
    await expectError(
      asUser(db, A, () =>
        db.query("insert into source_facts (user_id, source_id, fact_text, fact_type) values ($1, $2, 'stolen', 'skill')", [A, rows[0].id]),
      ),
    );
  });

  it("cannot log stats against another user's publication", async () => {
    const { rows } = await asService(db, () =>
      db.query<{ id: string }>("insert into publications (user_id, published_via) values ($1, 'manual') returning id", [B]),
    );
    await expectError(
      asUser(db, A, () =>
        db.query("insert into stats_snapshots (user_id, publication_id, checkpoint, impressions) values ($1, $2, '24h', 10)", [A, rows[0].id]),
      ),
    );
  });
});

describe("privilege boundaries", () => {
  it("users cannot change their own plan", async () => {
    await expectError(asUser(db, A, () => db.query("update profiles set plan = 'pro' where id = $1", [A])), /permission denied/);
  });

  it("daily cap respects the plan maximum", async () => {
    await expectError(asUser(db, A, () => db.query("update profiles set daily_post_cap = 3 where id = $1", [A])), /exceeds/);
    await asService(db, () => db.query("update profiles set plan = 'pro' where id = $1", [A]));
    await asUser(db, A, () => db.query("update profiles set daily_post_cap = 3 where id = $1", [A]));
    await asService(db, () => db.query("update profiles set plan = 'free' where id = $1", [A]));
    const { rows } = await db.query<{ daily_post_cap: number }>("select daily_post_cap from profiles where id = $1", [A]);
    expect(rows[0].daily_post_cap).toBe(1); // clamped on downgrade
  });

  it("LinkedIn token ciphertext is not readable by the browser role", async () => {
    await asService(db, () =>
      db.query(
        "insert into linkedin_connections (user_id, person_urn, access_token_enc, token_expires_at) values ($1, 'urn:li:person:abc', 'ciphertext', now() + interval '60 days')",
        [A],
      ),
    );
    const { rows } = await asUser(db, A, () => db.query<{ status: string }>("select status from linkedin_connections"));
    expect(rows[0].status).toBe("active");
    await expectError(asUser(db, A, () => db.query("select access_token_enc from linkedin_connections")), /permission denied/);
    await expectError(asUser(db, A, () => db.query("update linkedin_connections set status = 'active'")), /permission denied/);
  });

  it("users cannot write publications, subscriptions or safety events directly", async () => {
    await expectError(asUser(db, A, () => db.query("insert into publications (user_id, published_via) values ($1, 'api')", [A])));
    await expectError(
      asUser(db, A, () => db.query("insert into subscriptions (user_id, plan, status) values ($1, 'pro', 'active')", [A])),
    );
    await expectError(asUser(db, A, () => db.query("insert into safety_events (user_id, type) values ($1, 'api_401')", [A])));
  });

  it("users cannot delete their LLM usage ledger", async () => {
    await asUser(db, A, () => db.query("insert into llm_usage (user_id, kind) values ($1, 'draft')", [A]));
    await expectError(asUser(db, A, () => db.query("delete from llm_usage")), /permission denied/);
  });

  it("stats with source 'api' are server-only", async () => {
    const { rows } = await asService(db, () =>
      db.query<{ id: string }>("insert into publications (user_id, published_via) values ($1, 'manual') returning id", [A]),
    );
    await expectError(
      asUser(db, A, () =>
        db.query("insert into stats_snapshots (user_id, publication_id, checkpoint, source) values ($1, $2, '24h', 'api')", [A, rows[0].id]),
      ),
    );
    await asUser(db, A, () =>
      db.query("insert into stats_snapshots (user_id, publication_id, checkpoint, impressions) values ($1, $2, '24h', 500)", [A, rows[0].id]),
    );
  });
});

describe("topic research", () => {
  async function researchSource(userId: string) {
    const { rows } = await asService(db, () =>
      db.query<{ id: string }>("insert into sources (user_id, type, title) values ($1, 'research', 'Research: Postgres 18') returning id", [userId]),
    );
    return rows[0].id;
  }

  it("only the server can write research findings; users can read and delete them", async () => {
    const src = await researchSource(A);
    await asService(db, () =>
      db.query(
        "insert into source_facts (user_id, source_id, fact_text, fact_type, origin, source_url, topic) values ($1, $2, 'PostgreSQL 18 adds async I/O.', 'finding', 'research', 'https://www.postgresql.org/about/news/postgresql-18-released-3142/', 'Postgres 18')",
        [A, src],
      ),
    );
    await expectError(
      asUser(db, A, () =>
        db.query("insert into source_facts (user_id, source_id, fact_text, fact_type, origin, source_url) values ($1, $2, 'forged finding', 'finding', 'research', 'https://x.example')", [A, src]),
      ),
      /server only/,
    );
    await expectError(asUser(db, A, () => db.query("update source_facts set fact_text = 'edited finding' where source_id = $1", [src])), /server only/);
    const mine = await asUser(db, A, () => db.query<{ origin: string; user_confirmed: boolean }>("select origin, user_confirmed from source_facts where source_id = $1", [src]));
    expect(mine.rows).toEqual([{ origin: "research", user_confirmed: false }]);
    const theirs = await asUser(db, B, () => db.query("select id from source_facts where source_id = $1", [src]));
    expect(theirs.rows).toHaveLength(0);
    await asUser(db, A, () => db.query("delete from source_facts where source_id = $1", [src]));
  });

  it("research findings must carry a URL and the 'finding' type", async () => {
    const src = await researchSource(A);
    await expectError(
      asService(db, () => db.query("insert into source_facts (user_id, source_id, fact_text, fact_type, origin) values ($1, $2, 'no url', 'finding', 'research')", [A, src])),
    );
    await expectError(
      asService(db, () =>
        db.query("insert into source_facts (user_id, source_id, fact_text, fact_type, origin, source_url) values ($1, $2, 'bad url', 'finding', 'research', 'ftp://x')", [A, src]),
      ),
    );
  });

  it("users can't relabel their own facts as research", async () => {
    const { rows } = await asUser(db, A, () => db.query<{ id: string }>("insert into sources (user_id, type, title) values ($1, 'manual', 'Brag list') returning id", [A]));
    const f = await asUser(db, A, () =>
      db.query<{ id: string }>("insert into source_facts (user_id, source_id, fact_text, fact_type) values ($1, $2, 'Built a queue', 'project') returning id", [A, rows[0].id]),
    );
    await expectError(asUser(db, A, () => db.query("update source_facts set origin = 'research' where id = $1", [f.rows[0].id])), /origin|server only/);
  });

  it("drafts can only link the user's own research source", async () => {
    const mine = await researchSource(A);
    const theirs = await researchSource(B);
    await asUser(db, A, () => db.query("insert into drafts (user_id, body, research_source_id) values ($1, 'topic draft', $2)", [A, mine]));
    await expectError(asUser(db, A, () => db.query("insert into drafts (user_id, body, research_source_id) values ($1, 'x', $2)", [A, theirs])));
  });

  it("research drafts keep the same approval gate (fact-check pass + profile aligned)", async () => {
    const src = await researchSource(A);
    const { rows } = await asUser(db, A, () => db.query<{ id: string }>("insert into drafts (user_id, body, research_source_id) values ($1, 'researched', $2) returning id", [A, src]));
    const id = rows[0].id;
    await asService(db, () => db.query("update drafts set status = 'ready', factcheck_status = 'pass' where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])), /profile check/);
    await asService(db, () => db.query("update drafts set profile_check = 'aligned', factcheck_status = 'warn' where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])), /fact-check/);
    await asService(db, () => db.query("update drafts set factcheck_status = 'pass' where id = $1", [id]));
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
  });
});

describe("human-in-the-loop draft state machine", () => {
  it("new drafts cannot start approved or carry a fact-check verdict", async () => {
    await expectError(
      asUser(db, A, () => db.query("insert into drafts (user_id, body, status) values ($1, 'x', 'approved')", [A])),
      /must start/,
    );
    const { rows } = await asUser(db, A, () =>
      db.query<{ factcheck_status: string | null }>(
        "insert into drafts (user_id, body, factcheck_status) values ($1, 'x', 'pass') returning factcheck_status",
        [A],
      ),
    );
    expect(rows[0].factcheck_status).toBeNull();
  });

  it("users cannot forge a fact-check pass", async () => {
    const { rows } = await asUser(db, A, () =>
      db.query<{ id: string }>("insert into drafts (user_id, body) values ($1, 'I grew revenue 900%') returning id", [A]),
    );
    await expectError(
      asUser(db, A, () => db.query("update drafts set factcheck_status = 'pass' where id = $1", [rows[0].id])),
      /server only/,
    );
  });

  it("approval is blocked unless the fact-check passed", async () => {
    const id = await makeReadyDraft(A);
    await asService(db, () => db.query("update drafts set status = 'needs_proof', factcheck_status = 'warn' where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])));
  });

  it("approval is blocked unless the profile check is aligned", async () => {
    const id = await makeReadyDraft(A);
    for (const verdict of ["off_topic", "off_tone"]) {
      await asService(db, () => db.query("update drafts set profile_check = $2 where id = $1", [id, verdict]));
      await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])), /profile check/);
    }
    // no profile imported yet -> no check -> cannot approve
    await asService(db, () => db.query("update drafts set profile_check = null where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])), /profile check/);
    await asService(db, () => db.query("update drafts set profile_check = 'aligned' where id = $1", [id]));
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
  });

  it("users cannot forge a profile check", async () => {
    const { rows } = await asUser(db, A, () =>
      db.query<{ id: string; profile_check: string | null }>(
        "insert into drafts (user_id, body, profile_check) values ($1, 'x', 'aligned') returning id, profile_check",
        [A],
      ),
    );
    expect(rows[0].profile_check).toBeNull();
    await expectError(
      asUser(db, A, () => db.query("update drafts set profile_check = 'aligned' where id = $1", [rows[0].id])),
      /server only/,
    );
  });

  it("editing text or image clears the profile check", async () => {
    for (const edit of ["body = 'new text'", "media_path = 'u/img.png'"]) {
      const id = await makeReadyDraft(A);
      await asUser(db, A, () => db.query(`update drafts set ${edit} where id = $1`, [id]));
      const { rows } = await db.query<{ profile_check: string | null; profile_check_reason: string | null; factcheck_status: string | null }>(
        "select profile_check, profile_check_reason, factcheck_status from drafts where id = $1",
        [id],
      );
      expect(rows[0]).toEqual({ profile_check: null, profile_check_reason: null, factcheck_status: null });
    }
  });

  it("approval writes an audit entry with the exact text", async () => {
    const id = await makeReadyDraft(A, "Exact approved text");
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    const { rows } = await asUser(db, A, () =>
      db.query<{ actor: string; action: string; detail: { body: string } }>(
        "select actor, action, detail from audit_log where target = $1",
        [id],
      ),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor: "user", action: "draft.approved" });
    expect(rows[0].detail.body).toBe("Exact approved text");
  });

  it("users cannot mark a draft as published directly", async () => {
    const id = await makeReadyDraft(A);
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'published' where id = $1", [id])), /not allowed/);
  });

  it("scheduling needs approval and a future time", async () => {
    const id = await makeReadyDraft(A);
    await expectError(
      asUser(db, A, () =>
        db.query("update drafts set status = 'scheduled', scheduled_for = now() + interval '1 day' where id = $1", [id]),
      ),
    );
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    await expectError(
      asUser(db, A, () =>
        db.query("update drafts set status = 'scheduled', scheduled_for = now() - interval '1 day' where id = $1", [id]),
      ),
      /future/,
    );
    await asUser(db, A, () =>
      db.query("update drafts set status = 'scheduled', scheduled_for = now() + interval '1 day' where id = $1", [id]),
    );
  });

  it("editing after approval resets to ready and clears the fact-check", async () => {
    const id = await makeReadyDraft(A);
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    await asUser(db, A, () => db.query("update drafts set body = 'changed after approval' where id = $1", [id]));
    const { rows } = await db.query<{ status: string; factcheck_status: string | null; approved_at: string | null }>(
      "select status, factcheck_status, approved_at from drafts where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "ready", factcheck_status: null, approved_at: null });
    const pc = await db.query<{ profile_check: string | null }>("select profile_check from drafts where id = $1", [id]);
    expect(pc.rows[0].profile_check).toBeNull();
    await expectError(asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id])));
  });

  it("manual publish works only for approved drafts and logs rotation", async () => {
    const id = await makeReadyDraft(A);
    await expectError(asUser(db, A, () => db.query("select mark_published_manually($1, null)", [id])), /approved/);
    await asUser(db, A, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    await expectError(
      asUser(db, A, () => db.query("select mark_published_manually($1, 'https://evil.example.com/x')", [id])),
      /linkedin/,
    );
    await asUser(db, A, () => db.query("select mark_published_manually($1, 'https://www.linkedin.com/feed/update/urn:li:share:1')", [id]));
    const { rows } = await asUser(db, A, () =>
      db.query<{ status: string }>("select status from drafts where id = $1", [id]),
    );
    expect(rows[0].status).toBe("published");
    const log = await asUser(db, A, () => db.query("select id from rotation_log where draft_id = $1", [id]));
    expect(log.rows).toHaveLength(1);
    await expectError(asUser(db, A, () => db.query("update drafts set body = 'edit' where id = $1", [id])), /published/);
  });

  it("users cannot manually publish someone else's draft", async () => {
    const id = await makeReadyDraft(B);
    await asUser(db, B, () => db.query("update drafts set status = 'approved' where id = $1", [id]));
    await expectError(asUser(db, A, () => db.query("select mark_published_manually($1, null)", [id])), /not found/);
  });

  it("pausing is logged as a safety event", async () => {
    await asUser(db, A, () => db.query("update profiles set paused = true, paused_reason = 'holiday' where id = $1", [A]));
    const { rows } = await asUser(db, A, () => db.query<{ type: string }>("select type from safety_events"));
    expect(rows.map((r) => r.type)).toContain("user_pause");
  });

  it("vector fact retrieval only returns the caller's facts", async () => {
    const vec = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;
    for (const u of [A, B]) {
      const src = await asUser(db, u, () =>
        db.query<{ id: string }>("insert into sources (user_id, type, title) values ($1, 'manual', 'm') returning id", [u]),
      );
      await asUser(db, u, () =>
        db.query("insert into source_facts (user_id, source_id, fact_text, fact_type, embedding) values ($1, $2, $3, 'skill', $4)", [
          u,
          src.rows[0].id,
          `fact of ${u}`,
          vec,
        ]),
      );
    }
    const { rows } = await asUser(db, A, () => db.query<{ fact_text: string }>("select fact_text from match_source_facts($1, 10)", [vec]));
    expect(rows.map((r) => r.fact_text)).toEqual([`fact of ${A}`]);
  });

  it("deleting the auth user cascades all their data", async () => {
    await db.query("delete from auth.users where id = $1", [B]);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from drafts where user_id = $1", [B]);
    expect(rows[0].n).toBe(0);
  });
});
