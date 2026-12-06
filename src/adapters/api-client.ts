/**
 * Hardened Same-Origin Viewport API Client.
 * Attaches the server-injected rolling HMAC session token (X-LD-Token) + SameSite cookie
 * and silently refreshes expired tokens for long-running TV Mode sessions.
 */

let cachedToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

function readInitialToken(): string {
  if (cachedToken) return cachedToken;
  if (typeof document === "undefined") return "";
  const meta = document.querySelector<HTMLMetaElement>('meta[name="ld-api-token"]');
  cachedToken = meta?.content?.trim() || "";
  return cachedToken;
}

async function refreshToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch("/api/session", {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string };
      if (data?.token) {
        cachedToken = data.token;
        return cachedToken;
      }
    } catch {
      // ignore offline
    } finally {
      refreshInFlight = null;
    }
    return null;
  })();
  return refreshInFlight;
}

export async function viewportApiFetch(path: string): Promise<Response> {
  let token = readInitialToken();
  const buildHeaders = (tok: string): HeadersInit => ({
    Accept: "application/json",
    ...(tok ? { "X-LD-Token": tok } : {}),
  });

  let res = await fetch(path, {
    method: "GET",
    credentials: "same-origin",
    headers: buildHeaders(token),
  });

  if (res.status === 401 || res.status === 403) {
    const fresh = await refreshToken();
    if (fresh && fresh !== token) {
      token = fresh;
      res = await fetch(path, {
        method: "GET",
        credentials: "same-origin",
        headers: buildHeaders(token),
      });
    }
  }
  return res;
}
