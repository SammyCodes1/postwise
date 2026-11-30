import { env } from "../env";

// Official LinkedIn endpoints only. No scraping, no browser automation.
// Docs: Sign In with LinkedIn (OIDC), Share on LinkedIn, Posts API, Images API.

export const LINKEDIN_AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization";
export const LINKEDIN_TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
export const LINKEDIN_REVOKE_URL = "https://www.linkedin.com/oauth/v2/revoke";
export const LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
export const LINKEDIN_REST = "https://api.linkedin.com/rest";

/** Scopes for the publishing connection (separate from app login). */
export const SHARE_SCOPES = ["openid", "profile", "w_member_social"];

type FetchLike = typeof fetch;

export class LinkedInApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "LinkedInApiError";
  }
}

export function buildAuthorizeUrl(opts: { clientId: string; redirectUri: string; state: string; scopes?: string[] }): string {
  const u = new URL(LINKEDIN_AUTH_URL);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", opts.clientId);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  u.searchParams.set("state", opts.state);
  u.searchParams.set("scope", (opts.scopes ?? SHARE_SCOPES).join(" "));
  return u.toString();
}

export type TokenResponse = { access_token: string; expires_in: number; scope?: string; refresh_token?: string; refresh_token_expires_in?: number };

export async function exchangeCode(
  opts: { code: string; redirectUri: string; clientId: string; clientSecret: string },
  fetchImpl: FetchLike = fetch,
): Promise<TokenResponse> {
  const res = await fetchImpl(LINKEDIN_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: opts.code,
      redirect_uri: opts.redirectUri,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
    }),
  });
  if (!res.ok) throw new LinkedInApiError(res.status, `Token exchange failed (${res.status})`);
  return (await res.json()) as TokenResponse;
}

export async function getUserInfo(accessToken: string, fetchImpl: FetchLike = fetch): Promise<{ sub: string; name?: string; email?: string }> {
  const res = await fetchImpl(LINKEDIN_USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new LinkedInApiError(res.status, `userinfo failed (${res.status})`);
  return (await res.json()) as { sub: string; name?: string; email?: string };
}

export async function revokeToken(token: string, fetchImpl: FetchLike = fetch): Promise<boolean> {
  const res = await fetchImpl(LINKEDIN_REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.linkedinClientId(), client_secret: env.linkedinClientSecret(), token }),
  });
  return res.ok;
}

function restHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Linkedin-Version": env.linkedinApiVersion(),
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

/** Images API: initializeUpload then PUT the bytes. Returns the image URN. */
export async function uploadImage(
  opts: { accessToken: string; ownerUrn: string; bytes: ArrayBuffer; contentType: string },
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  const init = await fetchImpl(`${LINKEDIN_REST}/images?action=initializeUpload`, {
    method: "POST",
    headers: restHeaders(opts.accessToken),
    body: JSON.stringify({ initializeUploadRequest: { owner: opts.ownerUrn } }),
  });
  if (!init.ok) throw new LinkedInApiError(init.status, `Image upload init failed (${init.status})`);
  const data = (await init.json()) as { value: { uploadUrl: string; image: string } };
  const put = await fetchImpl(data.value.uploadUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${opts.accessToken}`, "Content-Type": opts.contentType },
    body: opts.bytes,
  });
  if (!put.ok) throw new LinkedInApiError(put.status, `Image upload failed (${put.status})`);
  return data.value.image;
}

export type CreatePostInput = {
  accessToken: string;
  authorUrn: string;
  commentary: string;
  imageUrn?: string | null;
  imageAlt?: string | null;
  article?: { url: string; title?: string | null } | null;
};

export function buildPostBody(input: Omit<CreatePostInput, "accessToken">) {
  const body: Record<string, unknown> = {
    author: input.authorUrn,
    commentary: input.commentary,
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  if (input.imageUrn) {
    body.content = { media: { id: input.imageUrn, ...(input.imageAlt ? { altText: input.imageAlt } : {}) } };
  } else if (input.article?.url) {
    body.content = { article: { source: input.article.url, title: input.article.title || input.article.url } };
  }
  return body;
}

/** Create a post as the member (w_member_social). Returns the post URN. */
export async function createPost(input: CreatePostInput, fetchImpl: FetchLike = fetch): Promise<{ urn: string; status: number }> {
  const { accessToken, ...rest } = input;
  const res = await fetchImpl(`${LINKEDIN_REST}/posts`, {
    method: "POST",
    headers: restHeaders(accessToken),
    body: JSON.stringify(buildPostBody(rest)),
  });
  if (res.status !== 201 && !res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { message?: string };
      detail = j.message ?? "";
    } catch {
      /* ignore */
    }
    throw new LinkedInApiError(res.status, detail || `Post failed (${res.status})`);
  }
  const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id") ?? "";
  return { urn, status: res.status };
}
