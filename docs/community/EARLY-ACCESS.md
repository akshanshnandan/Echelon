# Early Access interest list

Status: **built, off by default, not deployed.** No storage has been provisioned and no email has been collected. Turning it on is an owner decision (see the checklist below).

The list lets a visitor leave an email address to hear about Echelon Early Access, with explicit consent, and remove it again at any time. It is deliberately hard to switch on by accident: the API refuses to accept a single address unless the storage behind it is durable and a privacy contact is published.

## Pieces

| Piece | Path | Notes |
|---|---|---|
| Core logic, storage adapters, operator CLI | `echelon/early_access.py` | No FastAPI routes here; pure logic plus `HTTPException`s |
| API routes | `echelon/web_api.py` | `POST /api/early-access`, `POST /api/early-access/remove`; `/api/config` gains `early_access` |
| Rate limits | `echelon/web_api.py` (`PublicGuard`) | 5 signups/hour and 10 removals/hour per client (salted in-memory digests, same as the other public routes) |
| UI component | `web/src/community/EarlyAccess.tsx` | Self-contained panel; uses the shared `parchment-*` classes and `--command-*` tokens from `command-ui.css` |
| Client helpers | `web/src/community/earlyAccessApi.ts` | `fetchEarlyAccessConfig`, `earlyAccessOpen`, `joinEarlyAccess`, `leaveEarlyAccess`, consent constants mirrored from Python |
| Standalone page | `web/early-access.html` → `/early-access.html` | `noindex`; renders the panel; shows a "closed" notice while the list is off |
| Tests | `tests/test_early_access.py`, `web/src/community/EarlyAccess.test.tsx` | |

## When the list is open

The list is open only when **all four** hold:

| Variable | Required value | Why |
|---|---|---|
| `ECHELON_EARLY_ACCESS` | `1` | Feature flag. Anything else = off, the routes answer 404. |
| `ECHELON_EARLY_ACCESS_STORE` | `sqlite:///<absolute path>` (today the only adapter) | The path must be absolute, outside the repository, not a symlink or directory, and its parent directory must exist. |
| `ECHELON_EARLY_ACCESS_STORE_DURABLE` | `1` | The operator's attestation that the store survives restarts **and redeploys**. Without it the API answers 503 and drops the address. |
| `ECHELON_PRIVACY_CONTACT` | an email address or an `https://` URL | Shown next to the form so people can ask for deletion. Without it: 503. |

The web build also needs `VITE_EARLY_ACCESS=1`, otherwise the component never renders a form even if the API is open. Both sides must agree: the build flag alone shows the closed notice.

Order of checks in `POST /api/early-access` (the store is refused **before** the address, or even the request body, is looked at):

1. Flag off → **404**. Flag on but not ready (store missing, not durable, or no contact) → **503**. This happens before the body is parsed, so malformed requests get the same 404/503 and the body is discarded.
2. Body is not valid JSON or does not match the schema (missing or unknown fields) → 422.
3. Honeypot field `website` filled → 400.
4. `consent` not exactly `true` → 422.
5. `consent_version` differs from the server's `CONSENT_VERSION` → 409 ("reload the page"), so nobody is signed up under consent text they did not see.
6. Email fails strict validation (ASCII, one `@`, real-looking domain labels, ≤254 chars) → 422.
7. Accepted → **202** with `{status, removal_token}`, whether or not the address was already listed. The browser keeps the token in `localStorage` (`echelon-early-access-removal`) so the visitor can remove themselves later from the same browser.

`POST /api/early-access/remove` deletes by token. Flag off → 404 (before the body is parsed); no store configured → 503. It keeps working after the list is closed (flag still on, store still configured), so closing the list never strands anyone. It always answers `{status: "removed"}`, so a token reveals nothing about whether an address is listed.

## What is stored

One row per address, and nothing else:

| Column | Content |
|---|---|
| `email` | normalised (trimmed, casefolded) address, primary key |
| `created` | Unix time of the **first** signup (a repeat signup does not change it) |
| `consent_version` | e.g. `ea-v1-2026-12` |
| `removal_hash` | SHA-256 of the removal token (the token itself is never stored) |

No IP address, user agent, name, referrer or analytics identifier. The SQLite file is created with mode `0600` and `PRAGMA secure_delete=ON`. Rows older than **365 days** are purged on every signup and by the `purge` CLI. Nothing purges on a timer: if the list is closed (no signups), run `purge` on a schedule (see the checklist).

A repeat signup for an address already on the list **changes nothing**: the original `created` (so retention is not extended), `consent_version` and `removal_hash` are kept. The response looks identical (202 with a fresh token), so the form cannot be used to test whether an address is listed, but that fresh token is inert. Only the first browser's removal button works; this also means typing someone else's address never yields a working removal token for it. Anyone else is removed by the operator: `python -m echelon.early_access delete <email>`.

There is **no double opt-in**: the form cannot prove the person typing owns the address, so nobody may be emailed until they confirm (a required checklist item below).

### Consent text (version `ea-v1-2026-12`)

> I want to hear about Echelon Early Access. Email me about it. I can remove my address at any time.

Changing this text **must** bump `CONSENT_VERSION` in both `echelon/early_access.py` and `web/src/community/earlyAccessApi.ts` (a test checks they match).

### Privacy note shown under the form ("What we keep")

> Only your email address, the date you joined and which version of the text above you agreed to. No name, IP address or analytics are attached to it, and we don't sell or publish the list. Entries are deleted after 12 months, or sooner if you ask.
>
> To delete it, use the button below in this browser, or ask {ECHELON_PRIVACY_CONTACT}.

The intro above the form also says that joining "doesn't create an account, cost anything or promise a date." Before any invitation email is sent, the owner should confirm this note is accurate for the storage and mail tool actually chosen.

## Operator runbook

The CLI reads the same environment variables as the server:

```bash
python -m echelon.early_access status          # flag/reason/store/durable, never opens the store
python -m echelon.early_access count
python -m echelon.early_access delete someone@example.com   # deletion requests
python -m echelon.early_access purge           # drop rows past retention
python -m echelon.early_access export --yes    # CSV for sending invitations; handle as personal data
```

**Deletion request** (email to the privacy contact): run `delete <address>`, reply to confirm within 30 days, and do not keep the request email longer than needed. If the address is also on a mail tool you exported to, delete it there too.

**Sending invitations:** export, send with BCC or a mailing tool, include a one-line "you're getting this because you joined the Early Access list at playechelon.org; reply or use the remove button to be deleted". Delete exported CSVs after sending.

## Enable checklist (owner)

- [ ] Pick durable storage (options below) and confirm its disk survives a redeploy.
- [ ] Publish a privacy contact you actually read.
- [ ] Set the four server variables and rebuild the web app with `VITE_EARLY_ACCESS=1`.
- [ ] Run `python -m echelon.early_access status` on the server: it must say `reason=open durable=yes`.
- [ ] Sign up with a test address, restart and redeploy, check `count` is still 1, then remove it with the button.
- [ ] Link the page from the site (see "For imperial-ui" below).
- [ ] **Required before the first email: double opt-in.** Send each address a confirmation message and mail only those who confirm; never mail an unconfirmed address. The simplest route is importing the export into a newsletter tool that does this (see Storage options); name that tool in the privacy note.
- [ ] **Required: schedule the purge.** Run `python -m echelon.early_access purge` on a schedule (for example a daily cron or Render cron job) so rows never outlive 365 days, even while signups are closed.

## Why the current deployment does not qualify as durable

`render.yaml` deploys a Docker web service on Render's **free** plan. Render's free web services use an ephemeral filesystem: anything written to local disk is lost on every deploy, restart or spin-down, and persistent disks are only available on paid instances. A SQLite file there would silently lose signups, which is exactly what `ECHELON_EARLY_ACCESS_STORE_DURABLE` exists to prevent. **Do not set it to `1` on the free plan.**

## Storage options (analysis only, nothing provisioned)

Free tiers and limits change often; **verify every limit and term on the provider's pricing page at decision time.** All figures below are deliberately approximate.

| Option | Cost | Fit | Notes |
|---|---|---|---|
| **Render persistent disk** on a paid instance | Paid (small monthly cost for the instance + disk) | Best code fit: the existing `sqlite:///` adapter works unchanged, e.g. `sqlite:////var/data/early-access.db` | Disks attach to a single instance; back up with `export --yes` or a disk snapshot |
| **Self-hosted VPS** with a mounted volume | Low monthly cost; some providers have always-free VMs | Works unchanged with the SQLite adapter | You own patching, backups and TLS |
| **Turso (libSQL)** free tier | Free tier | SQLite dialect, so a small adapter (HTTP client) reuses the same SQL | Hosted; check data-region and retention terms |
| **Neon** or **Supabase** (Postgres) free tier | Free tier | Needs a Postgres adapter (~60 lines) | Free projects may suspend or pause when idle; check whether that risks data |
| **Cloudflare D1** free tier | Free tier | SQLite dialect, but reached through a Worker or the HTTP API | Adds a second platform to operate |
| **Hosted newsletter tool** (e.g. Buttondown, Mailchimp free plans) or a form tool | Free tiers exist | Bypasses this code entirely; the tool handles double opt-in and unsubscribe | Becomes a third-party processor; the privacy note must name it. Simplest to run, least control |

Recommendation: while the game is on Render free, **leave the list off.** If the owner wants it before a paid plan, the hosted-newsletter route needs no code. If/when the service moves to a paid instance, use a Render disk with the existing SQLite adapter.

## Adding a hosted adapter

1. Implement the `ContactStore` protocol in `echelon/early_access.py` (or a sibling module): attributes `name`, `durable`, and methods `insert_new` (add the address only if absent; never overwrite an existing row), `remove_by_token_hash`, `remove_by_email`, `purge_before`, `count`, `export`. Construction must be cheap (it happens per request) and must not connect until a method is called.
2. Register a factory in `ADAPTERS` under a URL scheme, e.g. `ADAPTERS["libsql"] = _libsql_store`. The factory receives the part after `scheme:///` and the durability attestation, and returns `None` if the target is unusable. Read credentials from their own environment variables, never from the URL in logs.
3. Add tests mirroring the SQLite ones in `tests/test_early_access.py` (round trip, removal by token, purge, refusal when misconfigured).
4. Add the provider to the privacy note if it processes the addresses.

## Relationship to the V2 playtest signup

`echelon/playtest_signup.py` (flag `ECHELON_PLAYTEST_SIGNUP`, 90-day retention, currently `false` in production `/api/config`) is a separate, narrower list for V2 multiplayer playtest invites. The two are independent: different tables, consent text and removal tokens. If the owner prefers one list, keep Early Access (it has the stricter durability gate) and retire the playtest signup after its 90-day retention has run out.

## For imperial-ui

- The component is `web/src/community/EarlyAccess.tsx` (`<EarlyAccess config? buildEnabled? />`). It uses only `parchment-notice`, `parchment-button`, `parchment-button-primary`, `parchment-button-secondary`, `parchment-button-small` and `--command-*` tokens, plus its own `early-access.css`.
- To link it from the home screen, show the link only when `earlyAccessOpen(config)` is true (`config` from `/api/config`), pointing at `/early-access.html`, or mount the component in a dialog.
- `LaunchHome.tsx`, `App.tsx`, `launch.css` and `command-ui.css` were **not** touched, to avoid conflicts with `feat/ws-f-imperial-ui`.
