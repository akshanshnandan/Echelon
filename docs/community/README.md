# Community kit

Docs and tooling for growing a player community without collecting more than we need. Nothing here publishes anything or uses paid services.

| Document | What it covers |
|---|---|
| [EARLY-ACCESS.md](EARLY-ACCESS.md) | The Early Access interest list: flags (off by default), the durable-storage requirement, the consent text, what is stored, the deletion runbook, storage options, and how to link it from the UI |
| [ANALYTICS-AUDIT.md](ANALYTICS-AUDIT.md) | What the site collects today (opt-in PostHog, browser storage, server logs) and privacy-respecting free options |
| [LICENSE-RECOMMENDATION.md](LICENSE-RECOMMENDATION.md) | Licence options for the owner. There is no LICENSE yet, so the "open source" claim in the About dialog is inaccurate until one is added |
| [playtest/PLAYTEST-SCRIPT.md](playtest/PLAYTEST-SCRIPT.md) | A 30–45 min moderated or unmoderated session: tasks, success criteria, neutral prompts and the debrief |
| [playtest/CHECKLIST.md](playtest/CHECKLIST.md) | Facilitator checklist for before, during and after a session, with data-retention steps |
| [playtest/FEEDBACK-FORM.md](playtest/FEEDBACK-FORM.md) + [feedback-form.schema.json](playtest/feedback-form.schema.json) | The feedback form, plus its JSON Schema (no identifier fields) |
| [playtest/BUG-REPORT-TEMPLATE.md](playtest/BUG-REPORT-TEMPLATE.md) | Bug template and severity scale |
| `.github/ISSUE_TEMPLATE/bug_report.yml`, `playtest_feedback.yml` | GitHub issue forms with a privacy notice |

Tests: `tests/test_early_access.py`, `tests/test_playtest_kit.py`, `web/src/community/EarlyAccess.test.tsx`.
