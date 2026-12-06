/**
 * Cloudflare Pages Function: /api/session
 * Silent rolling token refresh for long-running TV Mode / Explore browser tabs.
 * Protected by root middleware (requires same-origin Fetch Metadata + valid HttpOnly cookie).
 */
import { issueViewportSession, jsonApiResponse } from "./_guard.js";

export async function onRequestGet(context) {
  const { token, setCookie } = await issueViewportSession(context.request, context.env);
  return jsonApiResponse({ token }, 200, { "Set-Cookie": setCookie });
}
