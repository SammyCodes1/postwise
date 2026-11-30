// GitHub public data via the official REST API (no scraping). Read-only.

export type RepoInfo = {
  full_name: string;
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  topics?: string[];
  pushed_at: string;
  created_at: string;
  fork: boolean;
  archived: boolean;
  html_url: string;
};

export type FactDraft = {
  fact_text: string;
  fact_type: "project" | "skill" | "metric" | "role" | "cert" | "date";
  evidence_excerpt: string;
  evidence_locator: string;
  confidence: number;
};

export function isValidGithubUsername(u: string): boolean {
  return /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(u);
}

export async function fetchRepos(username: string, token?: string, fetchImpl: typeof fetch = fetch): Promise<RepoInfo[]> {
  if (!isValidGithubUsername(username)) throw new Error("That doesn't look like a GitHub username.");
  const res = await fetchImpl(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed&type=owner`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (res.status === 404) throw new Error("GitHub user not found.");
  if (!res.ok) throw new Error(`GitHub API error (${res.status}). Try again later.`);
  return (await res.json()) as RepoInfo[];
}

export async function fetchReadme(fullName: string, token?: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const res = await fetchImpl(`https://api.github.com/repos/${fullName}/readme`, {
    headers: { Accept: "application/vnd.github.raw", "X-GitHub-Api-Version": "2022-11-28", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) return null;
  return (await res.text()).slice(0, 4000);
}

function firstParagraph(md: string): string {
  return (
    md
      .replace(/<[^>]+>/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .split(/\n\s*\n/)
      .map((p) => p.replace(/^#+\s*/gm, "").replace(/\s+/g, " ").trim())
      .find((p) => p.length > 40 && !/^\[!\[/.test(p)) ?? ""
  ).slice(0, 280);
}

/** Turn repo metadata into atomic facts with evidence (plan §5.2). */
export function repoFacts(repos: RepoInfo[], readmes: Record<string, string | null> = {}): FactDraft[] {
  const own = repos.filter((r) => !r.fork && !r.archived);
  const facts: FactDraft[] = [];
  for (const r of own.slice(0, 30)) {
    const date = r.pushed_at.slice(0, 10);
    const bits = [`Built ${r.name} (repo ${r.full_name})`, r.language ? `in ${r.language}` : "", r.description ? `: ${r.description}` : ""];
    const excerpt = [`${r.full_name}`, r.language, `${r.stargazers_count} stars`, `${r.forks_count} forks`, `last push ${date}`, r.description].filter(Boolean).join(" · ");
    facts.push({ fact_text: bits.join(" ").replace(/\s+:/, ":").trim(), fact_type: "project", evidence_excerpt: excerpt, evidence_locator: `github:${r.full_name}`, confidence: 0.95 });
    if (r.stargazers_count > 0) {
      facts.push({
        fact_text: `${r.full_name} has ${r.stargazers_count} GitHub stars (as of import)`,
        fact_type: "metric",
        evidence_excerpt: `${r.stargazers_count} stars`,
        evidence_locator: `github:${r.full_name}#stars`,
        confidence: 0.95,
      });
    }
    const readme = readmes[r.full_name];
    if (readme) {
      const p = firstParagraph(readme);
      if (p) facts.push({ fact_text: `${r.name}: ${p}`, fact_type: "project", evidence_excerpt: p, evidence_locator: `github:${r.full_name}#readme`, confidence: 0.8 });
    }
  }
  const langs = new Map<string, number>();
  for (const r of own) if (r.language) langs.set(r.language, (langs.get(r.language) ?? 0) + 1);
  for (const [lang, n] of [...langs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)) {
    facts.push({ fact_text: `Writes ${lang} (${n} public repos)`, fact_type: "skill", evidence_excerpt: `${n} public repos with ${lang} as the main language`, evidence_locator: "github:languages", confidence: 0.9 });
  }
  return facts;
}
