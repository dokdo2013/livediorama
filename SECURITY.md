# Security policy

## Supported versions

| Version | Security fixes |
| :--- | :--- |
| v0.3.x / current `main` | Supported |
| Earlier versions | Upgrade to the current version |

This is a community-maintained project. Security fixes target the current version; there is no guaranteed response or backport schedule.

## Report a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/dokdo2013/livediorama/security/advisories/new) to report security issues privately. If private vulnerability reporting is temporarily unavailable, contact the repository maintainer via [GitHub (@dokdo2013)](https://github.com/dokdo2013) without posting exploit details in public issues.

Include the affected version or commit, component or endpoint, a minimal reproduction, likely impact, and any proposed mitigation. Send only sanitized evidence. Do not include active credentials, personal data, or a large captured dataset. Avoid public issues and pull requests containing exploit details before a fix is coordinated.

Reports are reviewed on a best-effort basis. The maintainer will coordinate reproduction, remediation, and disclosure with the reporter. If there is no acknowledgment after seven days, follow up through the other private channel. Do not probe third-party providers, exhaust quotas, or disrupt the hosted demo while testing.

## Zero-secret client policy

- Browser bundles, `VITE_*` variables, static assets, recorded samples, Storybook, and screenshots must contain no secrets. Anything delivered to a browser is public.
- Store required upstream credentials only in server-side deployment secrets. Keep Cloudflare deployment tokens in GitHub Actions secrets with the permissions needed for deployment.
- Never return upstream credentials to the client or include them in URLs, error bodies, telemetry, or logs. Redact sensitive headers and identifiers in reports.
- If a secret is exposed, revoke or rotate it first, remove the exposure, and review affected deployments and logs. Deleting a committed value does not invalidate it.

## Edge-cached proxy rules

Cloudflare Pages Functions under `functions/api/` mediate live feeds. Changes to these proxies must follow these rules:

1. **Fixed upstreams:** Use explicitly approved provider hosts and paths. Never accept an arbitrary destination URL, forward client credentials, or allow redirects to bypass upstream restrictions. These endpoints must not become open proxies or SSRF paths.
2. **Bounded inputs:** Validate coordinate ranges, identifiers, time ranges, and other parameters. Bound request size, upstream timeouts, response size, and work per request. Treat upstream JSON, HTML, and labels as untrusted input.
3. **Shared edge caching:** Cache public normalized responses with explicit freshness limits appropriate to the provider. Existing documented intervals are 20 seconds for AIS, 60 seconds for tracks, and five minutes for weather. Document berth-feed freshness separately when changing it. Bound cache-key variation and avoid one upstream request per viewer.
4. **Safe cache contents:** Never cache secrets, user-specific responses, or authentication errors as public data. Return sanitized errors and avoid cache poisoning through unchecked parameters or headers. Coordinate retries and backoff with upstream limits.
5. **Visible freshness:** Preserve observation / schedule timestamps and source identity. Show stale or failed data honestly and provide recorded-sample behavior where appropriate. Do not present recorded or inferred positions as live measurements.
6. **Provider terms:** Respect access conditions, attribution, and redistribution limits. Do not bypass authentication, access restrictions, or feed quotas. New Rail and Aviation providers require the same review.

These are contribution requirements, not a claim that every possible abuse case has been audited. LiveDiorama is a visualization and must not be used for navigation or operational traffic control.
