"use client";
import { Globe, ImageIcon, MessageSquare, Monitor, Moon, Repeat2, Send, Smartphone, Sparkles, Sun, ThumbsUp } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { claimRanges, foldIndex, previewText, QUICK_EDITS, type HighlightClaim, type PreviewMode, type QuickEditKind } from "@/lib/editor";
import { SubmitButton } from "./client";
import { btn, cx, input, surface } from "./ui";

type Props = {
  id: string;
  hook: string;
  body: string;
  hashtags: string[];
  articleUrl: string | null;
  claims: HighlightClaim[];
  editable: boolean;
  isApproved: boolean;
  aiEnabled: boolean;
  author: { name: string; headline: string | null };
  imageUrl: string | null;
  saveAction: (fd: FormData) => Promise<void>;
  quickEditAction: (fd: FormData) => Promise<void>;
  /** Rendered under the preview (scheduling / approve). */
  side?: ReactNode;
  /** Rendered under the editor (image upload). */
  below?: ReactNode;
};

const hlClass: Record<HighlightClaim["verdict"], string> = {
  supported: "hl-supported",
  unsupported: "hl-unsupported",
  contradicted: "hl-contradicted",
  opinion: "hl-opinion",
};

const shared = "px-3 py-2.5 text-sm leading-6 whitespace-pre-wrap break-words font-sans";

/** A textarea with claim highlights painted on a backdrop behind the (transparent) text. */
function HighlightTextarea({ value, onChange, claims, disabled, name, label }: { value: string; onChange: (v: string) => void; claims: HighlightClaim[]; disabled: boolean; name: string; label: string }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const { ranges } = useMemo(() => claimRanges(value, claims), [value, claims]);
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 220)}px`;
  }, [value]);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const r of ranges) {
    if (r.start > at) parts.push(value.slice(at, r.start));
    parts.push(
      <mark key={r.claimId} className={cx("text-transparent", hlClass[r.verdict])}>
        {value.slice(r.start, r.end)}
      </mark>,
    );
    at = r.end;
  }
  parts.push(value.slice(at) + "\n");
  return (
    <div className="relative rounded-[11px] border border-line bg-paper transition focus-within:border-accent focus-within:bg-card focus-within:ring-2 focus-within:ring-accent/25">
      <div aria-hidden className={cx(shared, "pointer-events-none absolute inset-0 overflow-hidden text-transparent")}>
        {parts}
      </div>
      <textarea
        ref={ta}
        name={name}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cx(shared, "relative block w-full resize-none overflow-hidden bg-transparent text-ink caret-accent outline-none placeholder:text-muted disabled:opacity-70")}
        rows={10}
      />
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string; icon: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-0.5 rounded-[10px] border border-line bg-paper p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cx("inline-flex items-center gap-1 rounded-[7px] px-2 py-1 font-semibold transition [&>svg]:h-3.5 [&>svg]:w-3.5", value === o.v ? "bg-card text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink")}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** LinkedIn-style feed card. Approximate: LinkedIn's real rendering can differ slightly. */
export function LinkedInPreview({ text, author, mode, skin, imageUrl, articleUrl }: { text: string; author: Props["author"]; mode: PreviewMode; skin: "light" | "dark"; imageUrl: string | null; articleUrl: string | null }) {
  const [open, setOpen] = useState(false);
  const fold = foldIndex(text, mode);
  const cut = !open && fold < text.length;
  const shown = cut ? text.slice(0, fold).trimEnd() : text;
  const dark = skin === "dark";
  const c = dark
    ? { bg: "#1b1f23", line: "#2e3338", text: "#e8e6e3", sub: "#a8abae", tag: "#71b7fb" }
    : { bg: "#ffffff", line: "#e0dfdc", text: "#191919", sub: "#666666", tag: "#0a66c2" };
  const render = (s: string) =>
    s.split(/(#[\p{L}\p{N}_]+)/u).map((p, i) =>
      /^#[\p{L}\p{N}_]+$/u.test(p) ? (
        <span key={i} style={{ color: c.tag, fontWeight: 600 }}>
          {p}
        </span>
      ) : (
        <span key={i}>{p}</span>
      ),
    );
  return (
    <div
      className={cx("mx-auto overflow-hidden rounded-[10px] border transition-[max-width] duration-300", mode === "mobile" ? "max-w-[360px]" : "max-w-[555px]")}
      style={{ background: c.bg, borderColor: c.line, color: c.text, fontFamily: '-apple-system, "Segoe UI", Roboto, system-ui, sans-serif' }}
    >
      <div className="flex gap-2.5 px-4 pb-1.5 pt-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#f59e0b] to-[#c93c1f] text-lg font-bold text-white" aria-hidden>
          {author.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 text-[12px] leading-4" style={{ color: c.sub }}>
          <p className="truncate text-[14px] font-semibold leading-5" style={{ color: c.text }}>
            {author.name}
          </p>
          {author.headline && <p className="line-clamp-1">{author.headline}</p>}
          <p className="mt-0.5 inline-flex items-center gap-1">
            Now · <Globe aria-hidden className="h-3 w-3" />
          </p>
        </div>
      </div>
      <div className="px-4 pb-2 text-[14px] leading-[20px] whitespace-pre-wrap break-words">
        {text ? render(shown) : <span style={{ color: c.sub }}>Start writing to see your post…</span>}
        {cut && (
          <button type="button" onClick={() => setOpen(true)} className="ml-0.5 hover:underline" style={{ color: c.sub }}>
            …see more
          </button>
        )}
      </div>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="max-h-80 w-full object-cover" />
      )}
      {!imageUrl && articleUrl && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-md border px-3 py-2 text-xs" style={{ borderColor: c.line, color: c.sub }}>
          <ImageIcon aria-hidden className="h-4 w-4" /> <span className="truncate">{articleUrl.replace(/^https?:\/\//, "")}</span>
        </div>
      )}
      <div className="flex justify-around border-t px-2 py-1.5 text-[13px] font-semibold" style={{ borderColor: c.line, color: c.sub }} aria-hidden>
        <span className="inline-flex items-center gap-1.5 px-2 py-1">
          <ThumbsUp className="h-4 w-4" /> Like
        </span>
        <span className="inline-flex items-center gap-1.5 px-2 py-1">
          <MessageSquare className="h-4 w-4" /> Comment
        </span>
        <span className="inline-flex items-center gap-1.5 px-2 py-1">
          <Repeat2 className="h-4 w-4" /> Repost
        </span>
        <span className="inline-flex items-center gap-1.5 px-2 py-1">
          <Send className="h-4 w-4" /> Send
        </span>
      </div>
    </div>
  );
}

export function DraftWorkbench(p: Props) {
  const [hook, setHook] = useState(p.hook);
  const [body, setBody] = useState(p.body);
  const [tags, setTags] = useState(p.hashtags.join(", "));
  const [article, setArticle] = useState(p.articleUrl ?? "");
  const [mode, setMode] = useState<PreviewMode>("desktop");
  const [skin, setSkin] = useState<"light" | "dark">("light");
  const hashtags = tags.split(",").map((t) => t.trim()).filter(Boolean);
  const text = previewText({ hook, body, hashtags });
  const fold = foldIndex(text, mode);
  const dirty = hook !== p.hook || body !== p.body || tags !== p.hashtags.join(", ") || article !== (p.articleUrl ?? "");
  const factual = p.claims.filter((c) => c.verdict !== "opinion");
  const { missing } = useMemo(() => claimRanges(body, factual), [body, factual]);
  const changedClaims = dirty ? missing.length : 0;
  const hookFits = hook.trim().length <= fold;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={cx(surface, "p-5")} aria-labelledby="edit-h">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="edit-h" className="font-display text-lg font-semibold">
            Edit
          </h2>
          {dirty && <span className="animate-fade rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">Unsaved changes</span>}
        </div>
        <form action={p.saveAction} className="space-y-3">
          <input type="hidden" name="id" value={p.id} />
          <label className="block space-y-1.5">
            <span className="flex justify-between text-xs font-semibold text-muted">
              <span>Hook</span>
              <span className={hookFits ? "" : "text-warn"}>
                {hook.trim().length} / {fold} before &ldquo;…see more&rdquo;
              </span>
            </span>
            <textarea name="hook" rows={2} className={cx(input, "font-semibold")} value={hook} onChange={(e) => setHook(e.target.value)} disabled={!p.editable} />
          </label>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-muted">
              <span>Body · claims highlighted live</span>
              <span className={text.length > 3000 ? "text-bad" : ""}>{text.length.toLocaleString()} / 3,000</span>
            </div>
            <HighlightTextarea name="body" label="Body" value={body} onChange={setBody} claims={p.claims} disabled={!p.editable} />
            <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
              <div className={cx("h-full rounded-full transition-[width] duration-300", text.length > 3000 ? "bg-bad" : "bg-proof-strong")} style={{ width: `${Math.min(100, (text.length / 3000) * 100)}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <span className="hl-supported inline-block h-2.5 w-4" /> supported
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="hl-unsupported inline-block h-2.5 w-4" /> needs proof
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="hl-contradicted inline-block h-2.5 w-4" /> contradicted
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="hl-opinion inline-block h-2.5 w-4" /> opinion
              </span>
            </div>
            {changedClaims > 0 && (
              <p className="animate-fade text-xs font-medium text-warn" role="status">
                {changedClaims} checked claim{changedClaims === 1 ? "" : "s"} changed. Save to re-run the fact-check.
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted">Hashtags (comma-separated)</span>
              <input name="hashtags" className={input} value={tags} onChange={(e) => setTags(e.target.value)} disabled={!p.editable} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted">Article link (optional)</span>
              <input name="article_url" className={input} value={article} onChange={(e) => setArticle(e.target.value)} placeholder="https://…" disabled={!p.editable} />
            </label>
          </div>
          {p.editable && (
            <div className="flex flex-wrap items-center gap-2">
              <SubmitButton className={btn.primary} pendingText="Saving and checking…">
                Save and re-check
              </SubmitButton>
              {p.isApproved && <span className="text-xs text-warn">Saving changes removes the approval.</span>}
            </div>
          )}
        </form>
        {p.editable && (
          <form action={p.quickEditAction} className="mt-4 border-t border-line pt-4">
            <input type="hidden" name="id" value={p.id} />
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted">
              <Sparkles aria-hidden className="h-3.5 w-3.5 text-accent" /> Quick edits {dirty ? "(save your changes first)" : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(QUICK_EDITS) as QuickEditKind[]).map((k) => (
                <button
                  key={k}
                  name="kind"
                  value={k}
                  disabled={!p.aiEnabled || dirty}
                  title={!p.aiEnabled ? "Needs OPENAI_API_KEY" : "Rewrites in your voice, keeps every fact, then re-checks"}
                  className="rounded-[9px] border border-line bg-paper px-2.5 py-1 text-xs font-semibold text-ink-2 transition hover:border-accent hover:text-accent-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink-2"
                >
                  {QUICK_EDITS[k].label}
                </button>
              ))}
            </div>
            {!p.aiEnabled && <p className="mt-2 text-xs text-muted">Quick edits need OPENAI_API_KEY.</p>}
          </form>
        )}
        {p.below}
      </section>

      <div className="space-y-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted">Live LinkedIn preview</span>
            <div className="flex gap-1.5">
              <Seg
                label="Preview size"
                value={mode}
                onChange={setMode}
                options={[
                  { v: "desktop", label: "Desktop", icon: <Monitor aria-hidden /> },
                  { v: "mobile", label: "Mobile", icon: <Smartphone aria-hidden /> },
                ]}
              />
              <Seg
                label="Preview theme"
                value={skin}
                onChange={setSkin}
                options={[
                  { v: "light", label: "", icon: <Sun aria-label="Light" /> },
                  { v: "dark", label: "", icon: <Moon aria-label="Dark" /> },
                ]}
              />
            </div>
          </div>
          <LinkedInPreview text={text} author={p.author} mode={mode} skin={skin} imageUrl={p.imageUrl} articleUrl={article || null} />
          <p className="mt-2 text-center text-[11px] text-muted">Approximate. Shows roughly what fits above &ldquo;…see more&rdquo;.</p>
        </div>
        {p.side}
      </div>
    </div>
  );
}
