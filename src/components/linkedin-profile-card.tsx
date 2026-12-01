import { SubmitButton } from "./client";
import { FileDrop } from "./file-drop";
import { Badge, btn, Card, Field, input, Notice } from "./ui";
import type { StoredLinkedInProfile } from "@/lib/services/profile";
import { importLinkedInExport, saveLinkedInProfileManual } from "@/app/dashboard/voice/profile-actions";

/** Import / edit the user's LinkedIn profile (export upload or manual paste). */
export function LinkedInProfileCard({ profile, back, preview = false }: { profile: StoredLinkedInProfile | null; back: string; preview?: boolean }) {
  return (
    <div id="linkedin-profile" className="scroll-mt-20">
      <Card
        title="Your LinkedIn profile"
        description="Sign-in with LinkedIn doesn't share your headline or About, so bring them in here. Every draft is checked against this profile, and drafts can't be approved until it's imported."
        actions={
          profile ? (
            <Badge color="green">Imported {profile.import_source === "export" ? "from export" : "manually"}</Badge>
          ) : (
            <Badge color="amber">Not imported</Badge>
          )
        }
      >
        {preview && (
          <div className="mb-4">
            <Notice kind="warning">Preview mode: configure Supabase to save your profile.</Notice>
          </div>
        )}
        {profile && (
          <div className="mb-5 rounded-xl border border-line bg-paper p-4 text-sm">
            {profile.headline && <p className="font-medium text-ink">{profile.headline}</p>}
            {profile.about && <p className="mt-1 line-clamp-3 text-ink-2">{profile.about}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted">Usual topics ({profile.topics_source === "llm" ? "AI" : profile.topics_source === "manual" ? "yours" : "keywords"}):</span>
              {profile.topics.length ? profile.topics.map((t) => <Badge key={t}>{t}</Badge>) : <span className="text-xs text-muted">none yet</span>}
            </div>
            <p className="mt-2 text-xs text-muted">{profile.recent_posts.length} past posts on file.</p>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <form action={importLinkedInExport} className="space-y-3">
            <input type="hidden" name="back" value={back} />
            <h3 className="text-sm font-semibold text-ink">Option A: upload your LinkedIn data export</h3>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-ink-2">
              <li>
                On LinkedIn: <strong>Me → Settings &amp; Privacy → Data privacy → Get a copy of your data</strong>.
              </li>
              <li>Pick the files you want (Profile and Shares), request the archive, and download it when LinkedIn emails you.</li>
              <li>Upload the .zip, or just Profile.csv and Shares.csv (max 5 MB).</li>
            </ol>
            <FileDrop name="files" multiple accept=".zip,.csv,application/zip,text/csv" hint=".zip, or Profile.csv and Shares.csv · max 5 MB" />
            <SubmitButton className={btn.primary} pendingText="Importing…">
              Import export
            </SubmitButton>
            <p className="text-xs text-muted">We read only Headline, Summary and the text of your own past posts. Nothing else is stored.</p>
          </form>

          <form action={saveLinkedInProfileManual} className="space-y-3">
            <input type="hidden" name="back" value={back} />
            <h3 className="text-sm font-semibold text-ink">Option B: paste it in</h3>
            <Field label="Headline">
              <input name="headline" className={input} defaultValue={profile?.headline ?? ""} maxLength={500} placeholder="Backend engineer · Node.js & Postgres" />
            </Field>
            <Field label="About">
              <textarea name="about" rows={4} className={input} defaultValue={profile?.about ?? ""} maxLength={5000} />
            </Field>
            <Field label="Recent posts" hint="Separate posts with a line containing --- .">
              <textarea name="posts" rows={5} className={input} defaultValue={(profile?.recent_posts ?? []).join("\n---\n")} />
            </Field>
            <Field label="Usual topics (optional)" hint="Comma-separated. Leave empty and we'll work them out.">
              <input name="topics" className={input} defaultValue={profile?.topics_source === "manual" ? profile.topics.join(", ") : ""} />
            </Field>
            <SubmitButton className={btn.secondary} pendingText="Saving…">
              Save profile
            </SubmitButton>
          </form>
        </div>
      </Card>
    </div>
  );
}
