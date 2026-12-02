# Echelon launch handoff

## Public domain

[Play Echelon](https://playechelon.org/) and [Field Command](https://playechelon.org/field-command.html) are the canonical public entries. The Open Graph and X cards use the same domain and the 1200 × 630 preview. Shared challenges and Command results created from the Render hostname use the public domain. Local development links keep their current origin. Replay navigation uses relative links, and Field Command recordings can be downloaded as JSON and opened through the replay import screen.

The existing Render Docker web service serves both Vite entries and the API. Keep the health check at `/api/health`. The official domain and Render origin returned HTTP 200 during verification. Review the intended commit before deploying it from the dashboard. [Render custom domains](https://render.com/docs/custom-domains) · [Render health checks](https://render.com/docs/health-checks)

## Launch media

- [Website trailer](../../web/public/launch/echelon-trailer.mp4), 34.5 seconds, with [English captions](../../web/public/launch/echelon-trailer.vtt)
- [Landscape X cut](echelon-x.mp4), 17.6 seconds
- [1200 × 630 social preview](../../web/public/launch/echelon-og.jpg)

The footage uses a verified 15v15 Field Command v3 recording and direct browser capture of recruitment and formation selection. Replay shots render 30 distinct moments per second. Browser footage retains its original capture cadence. Both cuts use 1080p H.264, stereo AAC, original synthesized game effects, and Echelon's cinematic score. [Asset manifest](../field-command/ASSETS.md)

From `web`, run `node scripts/capture-cinematic.mjs` against the locally served production build. Set `FIELD_URL` if the page is on a port other than 4199. Run `node scripts/render-cinematic.mjs` to render the verified replay, then `node scripts/edit-cinematic.mjs` with FFmpeg on `PATH` or `FFMPEG_EXE` set. The editor also exports the social preview. The capture and audio masters stay in `web/node_modules/.cache/cinematic`. If the browser takes longer to load, set `CINEMATIC_HUD_START` to the first frame time after the formation order is issued in `hud.webm`. Set `LAUNCH_FONT` to use a local bold serif font.

## Analytics and feedback

**Production status.** The public `/api/config` returned an empty PostHog project token and the HTTPS ingestion host `https://us.i.posthog.com`. The live Privacy panel disabled analytics opt-in and no PostHog capture request was observed. Production event delivery is blocked until the intended public project token is configured. The local browser test uses intercepted transport to verify the event payloads and consent behavior. It does not demonstrate production delivery.

In the Render service environment, set the intended public project token as `ECHELON_POSTHOG_PROJECT_TOKEN` and its project ingestion host as `ECHELON_POSTHOG_HOST`. Keep private API keys out of both settings and source control. After deploying, opt in from a fresh browser on the public domain and confirm the resulting events in the intended PostHog project's **Activity → Live** view. After opting out, repeat a battle start and confirm that no new capture arrives. [Render environment variables](https://render.com/docs/configure-environment-variables) · [PostHog Activity](https://posthog.com/docs/activity)

| Owner metric | Where to look |
| --- | --- |
| Page visits | PostHog `page_view`, broken down by `page` |
| Battles started and completed | `battle_started` and `battle_completed`, filtered to `mode=field_command` for Field Command |
| Recruitment and quick starts | `field_draft_completed`, broken down by `source` |
| Tutorials | `field_tutorial`, broken down by `kind` for starts and completions |
| Rematches | `field_rematch` |
| Replay downloads | `replay_downloaded`, broken down by `mode` |
| Optional player ratings | Render service **Logs**, filtered to `player_feedback` for numeric rating and category |

Use a PostHog Trends insight for each count of opted-in activity. These are event counts from consenting browsers. The separate feedback endpoint accepts ratings independently of the analytics choice. One production browser smoke submission received HTTP 202 and displayed the confirmation. [PostHog Trends](https://posthog.com/docs/product-analytics/trends/overview)

## Deployment check

After an approved deploy, confirm HTTPS and `/api/health`, open the homepage and Field Command on desktop and mobile, finish a Quick Battle, and export and re-open its recording. Check the Arena and Research pages. Play the trailer with captions, fetch the absolute social image, and open a shared challenge in a fresh browser.
