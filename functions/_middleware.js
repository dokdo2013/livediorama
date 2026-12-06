/**
 * Cloudflare Pages Root Middleware:
 * 1. On HTML document loads, issues a rotating HttpOnly SameSite=Strict session cookie
 *    and injects <meta name="ld-api-token"> so the LiveDiorama canvas can authenticate.
 * 2. On every /api/* request, enforces strict same-origin Fetch Metadata, HMAC token + cookie
 *    verification, and per-IP burst rate limiting before any upstream data source is touched.
 */
import { issueViewportSession, verifyViewportApiRequest } from "./api/_guard.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  // Enforce viewport-only access barrier on all /api/* routes
  if (url.pathname.startsWith("/api/")) {
    const isRefresh = url.pathname === "/api/session";
    const blocked = await verifyViewportApiRequest(request, env, {
      allowCookieOnly: isRefresh,
    });
    if (blocked) return blocked;
    return context.next();
  }

  // Pass through non-HTML static assets (JS/CSS/JSON/LDM/images) at zero overhead
  const response = await context.next();
  const ct = (response.headers.get("Content-Type") || "").toLowerCase();
  if (
    request.method !== "GET" ||
    response.status !== 200 ||
    !ct.includes("text/html") ||
    url.pathname.startsWith("/storybook")
  ) {
    return response;
  }

  const { token, setCookie } = await issueViewportSession(request, env);
  const rewritten = new HTMLRewriter()
    .on("head", {
      element(el) {
        el.append(`<meta name="ld-api-token" content="${token}">`, { html: true });
      },
    })
    .transform(response);

  const out = new Response(rewritten.body, rewritten);
  out.headers.append("Set-Cookie", setCookie);
  out.headers.set("Cache-Control", "private, no-store, max-age=0");
  out.headers.delete("ETag");
  out.headers.delete("Last-Modified");
  return out;
}
