# Analytics and data-collection audit

Scope: what playechelon.org collects today (production `main` @ `eb2b527`, checked 2026-12-09) and privacy-respecting, free options for the future. **Recommendations only.** Nothing has been changed, enabled or provisioned.

## Summary

- The only third-party analytics is **PostHog, opt-in**. It is configured in production: `/api/config` returns a PostHog project token, so the consent banner is shown. The token is a public, write-only project key, and this audit does not reproduce it. Nothing is sent until the visitor clicks "Enable analytics". Global Privacy Control and Do Not Track block it entirely.
- There are no cookies set by Echelon, no session recording, no autocapture, no fingerprinting, no ad or social pixels, and no third-party fonts or CDNs. Fonts are self-hosted under `web/public/fonts/` (OFL).
- Server-side, sessions live in memory. Feedback logs only a rating and a category. The rate limiter keeps salted hashes in memory. The V2 playtest signup is **off** in production (`"playtest_signup": false`).
- Main gaps: (1) the PostHog project should be confirmed to discard IPs; (2) access logs on the host may contain IPs and are not described precisely; (3) there is no standalone privacy page that can be linked from outside the app.

## Inventory

### Browser → PostHog (only after opt-in)

Source: `web/src/analytics.ts`, used by `App.tsx`, `CommandView.tsx`, `LaunchHome.tsx`, the multiplayer entry `multiplayer/main.tsx`, and Field Command's `gameplay/telemetry.ts` (its page view and battle events). Every call goes through the same consent check and property allowlist.

| Setting | Value | Effect |
|---|---|---|
| Consent | `localStorage["echelon-analytics"]` = `on` / `off`; unset = no choice yet | The SDK is not even downloaded until `on` |
| GPC / DNT | `navigator.globalPrivacyControl` or `doNotTrack === "1"` | Forced off; the enable button is disabled |
| `autocapture`, `capture_pageview`, `capture_pageleave` | off | Only explicitly named events are sent |
| `disable_session_recording`, `disable_surveys`, `advanced_disable_flags` | on | No replays, surveys or feature-flag calls |
| `person_profiles` | `never` | No person profiles |
| `persistence` | `memory` | No PostHog cookie or localStorage; a new anonymous `distinct_id` every page load |
| `$geoip_disable` | `true` on every event | No GeoIP enrichment |
| Property allowlist (`before_send`) | `page, mode, map, opponent, duration_seconds, winner, source, kind, speed, battle_size` (+ token, distinct_id, the two `$` flags) | Everything else the SDK adds is stripped, including URL, referrer, screen and browser properties |
| Host | `ECHELON_POSTHOG_HOST`, default `https://us.i.posthog.com` | US region |

Events (fixed TypeScript union): `page_view`, `play_opened`, `battle_started`, `battle_completed`, `replay_downloaded`, `app_error` (source + kind categories only), `field_draft_completed`, `field_tutorial`, `field_rematch`, `field_speed_selected`, `multiplayer_interest`, `multiplayer_room_created`, `multiplayer_match_started`, `multiplayer_match_completed`, `arena_interest`, `returning_player`, `playtest_signup`.

`returning_player` uses `localStorage["echelon-last-consented-visit"]` (a timestamp), written **only** while consent is on.

**Caveat:** like any HTTP request, PostHog receives the visitor's IP address when an event is sent. `$geoip_disable` stops geolocation, but whether PostHog stores the IP depends on the project setting "Discard client IP data", which is a dashboard setting not visible from the repo. See R1.

### Browser storage written by Echelon (no cookies)

| Key | Storage | Purpose | Personal? |
|---|---|---|---|
| `echelon-analytics` | local | analytics choice | no |
| `echelon-last-consented-visit` | local | returning-player check, only with consent | pseudonymous timestamp |
| `echelon-playtest-removal` | local | removal token for the V2 playtest signup | links to a stored email, if signed up |
| `echelon-early-access-removal` | local | removal token for the Early Access list (new, off) | links to a stored email, if signed up |
| `echelon-online-seat` | session | multiplayer seat for reconnects | no (random seat secret) |
| `echelon-command-tutorial`, `field-briefing-dismissed`, `field-guidance-dismissed`, `field-reduced-effects`, `field-armies`, menu-audio settings, online guidance | local | UI preferences and saved armies | no |

All of these are strictly functional or consent-gated, so no cookie banner is legally needed for them in most jurisdictions. Verify with the owner's own legal view.

### Server

| What | Where | Retention |
|---|---|---|
| Game sessions | API process memory (`ECHELON_MAX_SESSIONS`, `ECHELON_SESSION_TTL` in `render.yaml`) | Until TTL expiry or restart |
| Feedback (`POST /api/feedback`) | One log line: `player_feedback rating=N category=X`. No text, no IDs | Host log retention |
| Rate limiting | In memory, salted BLAKE2s digests of the client address | Per window; lost on restart |
| V2 playtest signup | SQLite, only if `ECHELON_PLAYTEST_SIGNUP` + DB path are set. **Off in production** | 90 days |
| Early Access list | New on `feat/ws-e-community`, off by default, refuses without durable storage | 365 days |
| Access logs | uvicorn's default access log (spawned by `web/src/multiplayer/server.ts` without `--no-access-log`), plus Render's own HTTP logs | Render's log retention. May include client IPs, depending on forwarded headers |

## Recommendations (in priority order)

**R1. Confirm or enable "Discard client IP data" in the PostHog project** (dashboard → project settings). No code change is needed. Then say so in the privacy panel (`App.tsx` "Privacy and analytics"). If it cannot be confirmed, change the panel text to say PostHog may receive IP addresses.

**R2. Describe access logs precisely, or reduce them.** Either add `--no-access-log` to the uvicorn spawn in `server.ts` (errors are still logged), or keep the logs and state the retention in the privacy panel. The current "The hosting provider may process request metadata" is honest but vague.

**R3. Publish a standalone privacy page** (e.g. `/privacy.html` or keep `?view=privacy`, but linkable). It should cover analytics, the two signup lists, feedback, logs, the contact for deletion requests (`ECHELON_PRIVACY_CONTACT`) and a "last updated" date. The Early Access list will need it before it opens.

**R4. Keep PostHog consent-gated. Don't move to "analytics on by default".** The current setup is already among the most privacy-respecting PostHog configurations, and its free tier comfortably covers the site's volume. Verify current free-tier limits at decision time.

**R5. If an always-on, consent-free headcount is wanted,** prefer a cookieless, aggregate-only tool, and still honour GPC/DNT in the snippet:

| Option | Cost | Hosting | Notes |
|---|---|---|---|
| **Server-log counts** | free | none | Count `page_view`-like requests from existing logs. Zero third parties; crude but sufficient for "how many visits" |
| **GoatCounter** | free for non-commercial use (hosted), or self-host | goatcounter.com or own server | No cookies, no personal data, open source, tiny script |
| **Umami** or **Plausible CE** (self-hosted) | free software; needs a server + database | own server (not Render free: no durable disk) | Cookieless, aggregate. Both also offer paid hosted plans |
| **Cloudflare Web Analytics** | free | Cloudflare | Cookieless beacon. Only worth it if the domain is already on Cloudflare; adds a large third party |

Running both PostHog (opt-in) and a cookieless counter is reasonable: the counter gives totals, PostHog gives funnel events from people who opted in. Don't add a second tool until there is a question the current events cannot answer.

**R6. Small hygiene items**
- `distinct_id` is allowlisted and random per page load, which is fine. Keep `persistence: "memory"` so it never becomes a long-lived identifier.
- Keep the property allowlist and event union as the review gate: any new event or property should update the privacy panel text in the same change.
- The playtest kit (`docs/community/playtest/`) and GitHub issue templates tell testers not to post personal data. Keep issue forms free of email fields.

## How this was checked

- Read `web/src/analytics.ts`, the `track(` and storage call sites (`rg "track\(|localStorage\.|sessionStorage\."`), the `App.tsx` privacy panel, `echelon/web_api.py` (config, feedback, rate limiter), `render.yaml` and `web/src/multiplayer/server.ts`.
- `GET https://playechelon.org/api/config` (public) showed an analytics token present and `playtest_signup: false`.
- Not checked: the PostHog dashboard settings, Render log retention and the Render dashboard environment. These need the owner's account.
