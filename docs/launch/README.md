# Echelon launch handoff

## Assets

- [Cinematic trailer](../../web/public/launch/echelon-trailer.mp4) and [X cut](echelon-x.mp4)
- [Homepage still](../../web/public/launch/field-command.jpg), [1200 × 630 social card](../../web/public/launch/echelon-og.jpg), and [favicon](../../web/public/favicon.svg)

The trailers use the real 15v15 battlefield and draft UI, an animated title card, and Echelon's own synthesized music and effects. The MP4s use 1080p H.264 and stereo AAC. The battlefield shots render 30 distinct timestamps per second from a verified browser battle. The draft retains its native 25 fps capture cadence. [Asset manifest](../field-command/ASSETS.md) · [X Media Studio encoding guidance](https://help.x.com/en/using-x/media-studio-faqs)

To reproduce from `web`, run `node scripts/capture-cinematic.mjs` against the production build on port 4199, or set `FIELD_URL` to the Field Command page. Run `node scripts/render-cinematic.mjs` to render the verified replay and its spatial effects, then run `node scripts/edit-cinematic.mjs` with FFmpeg on `PATH` or `FFMPEG_EXE` set. The recording, frames, and soundtrack masters stay in `web/node_modules/.cache/cinematic`. Set `LAUNCH_FONT` to use a local bold serif font. The homepage still and social card use the earlier launch capture scripts.

## Hosting and domain

Use the existing Render Docker web service and root `Dockerfile`. The app listens on `PORT` and serves the two Vite pages from the same origin as the API. Keep the health check at `/api/health`. Review the intended commit and trigger deployment from the dashboard after approval. [Render Docker services](https://render.com/docs/docker) · [Render health checks](https://render.com/docs/health-checks)

The share metadata uses `https://echelon-browser.onrender.com`. For an approved custom domain, add it in Render's Custom Domains settings, apply the DNS records Render displays at the registrar, verify the domain, and check HTTPS after TLS issuance. Update the absolute canonical and Open Graph URLs in both HTML entries once the canonical hostname is confirmed. [Render custom domains](https://render.com/docs/custom-domains) · [Render DNS guidance](https://render.com/docs/configure-other-dns)

## Analytics and verification

Analytics are optional. Set the public project token as `ECHELON_POSTHOG_PROJECT_TOKEN` and the project's HTTPS ingestion host as `ECHELON_POSTHOG_HOST` in the Render service environment. Use the project token for browser capture. Leave the token blank to keep capture unavailable. Review consent in a fresh browser session and verify events only appear after opt-in. [Render environment variables](https://render.com/docs/configure-environment-variables)

After an approved deploy, check HTTPS and `/api/health`, open the homepage and `/field-command.html` on desktop and mobile, start a Quick Battle, and export and re-open its recording. Verify the Arena, Research, and GitHub links, play the trailer with captions, and fetch the favicon and absolute social image from the public host. Preview a shared link before posting it.
