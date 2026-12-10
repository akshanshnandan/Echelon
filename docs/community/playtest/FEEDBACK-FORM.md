# Playtest feedback form

This is the readable version of [feedback-form.schema.json](feedback-form.schema.json). Fill in one per tester per session. It's an in-repo form, with no Google Forms or other third-party service. Save completed answers as a JSON file that matches the schema, or as a filled-in copy of this page. Either way, keep completed forms **private** (see the [CHECKLIST](CHECKLIST.md)). Don't commit them to the repo.

> [!IMPORTANT]
> This form never asks for your name, email, phone number, IP address or home address. Please don't write any of those in the free-text boxes either. You're identified only by a tester ID like **T07**.

The overall rating (1–5) and the category list are the same as the game's own in-game rating, which sends only a 1–5 score and one of `gameplay`, `controls`, `performance`, `bug`, `other` to `/api/feedback`.

---

## Part A: Session details (facilitator fills in, or tester if unmoderated)

| Question | Your answer | Schema field | Allowed values |
| --- | --- | --- | --- |
| Tester ID | `T__` | `tester_id` | `T` + 2 or 3 digits, e.g. `T01`, `T104` (required) |
| What was played | | `build` | Commit SHA, release tag, or `playechelon.org YYYY-MM-DD`, max 80 characters (required) |
| Browser | ☐ Chrome ☐ Edge ☐ Firefox ☐ Safari ☐ Samsung Internet ☐ Other | `browser` | `chrome` `edge` `firefox` `safari` `samsung-internet` `other` (required) |
| Browser version (optional) | | `browser_version` | Text, max 40 characters |
| Device | ☐ Desktop ☐ Laptop ☐ Tablet ☐ Phone | `device` | `desktop` `laptop` `tablet` `phone` (required) |
| Main input (optional) | ☐ Mouse + keyboard ☐ Trackpad ☐ Touch ☐ Mixed | `input_method` | `mouse-and-keyboard` `trackpad` `touch` `mixed` |
| Session type (optional) | ☐ Moderated ☐ Unmoderated | `session_type` | `moderated` `unmoderated` |
| Date | `YYYY-MM-DD` | `session_date` | Date only, no time (required) |

`form_version` is always `1` for this version of the form.

## Part B: Tasks

For each task:

- **Completion** (`completion`) is filled in by the facilitator, or by you if unmoderated:
  - `completed`: done without help
  - `completed_with_help`: needed a hint or had to look something up
  - `not_completed`: tried, then stopped or ran out of time
  - `skipped`: not attempted
- **Difficulty** (`difficulty`) is filled in by the tester: **1 = very easy … 5 = very hard**. Leave it blank if skipped.
- **Notes** (`notes`) are optional, max 500 characters, and must contain no personal details.

| Task | Schema key | Completion | Difficulty (1–5) | Notes |
| --- | --- | --- | --- | --- |
| 1. Start your first battle (Quick Battle) | `tasks.quick_battle` (required) | | | |
| 2. Give your army orders | `tasks.issue_orders` (required) | | | |
| 3. Finish the battle and read the after-action report | `tasks.after_action_report` (required) | | | |
| 4. Watch a replay | `tasks.watch_replay` (required) | | | |
| 5. Try the AI Arena | `tasks.ai_arena` (required) | | | |
| 6. Private multiplayer room with a friend (optional) | `tasks.multiplayer_room` (optional) | | | |

## Part C: Overall (tester fills in)

| Question | Your answer | Schema field | Allowed values |
| --- | --- | --- | --- |
| Overall, how would you rate this session? | ☐ 1 ☐ 2 ☐ 3 ☐ 4 ☐ 5 | `overall_rating` | Whole number 1 (poor) to 5 (great) (required) |
| Most of my feedback is about… | ☐ Gameplay ☐ Controls ☐ Performance ☐ A bug ☐ Something else | `category` | `gameplay` `controls` `performance` `bug` `other` (required) |
| Would you play Echelon again on your own time? | ☐ Yes ☐ Maybe ☐ No | `would_play_again` | `yes` `maybe` `no` (required) |

## Part D: Your thoughts (optional, tester or facilitator writes down)

Short answers are fine. Skip any you like.

| Question | Schema field | Max length |
| --- | --- | ---: |
| 1. In a sentence or two, how would you describe Echelon to a friend? | `answers.first_impression` | 500 |
| 2. What, if anything, was confusing or harder than you expected? | `answers.most_confusing` | 1000 |
| 3. What, if anything, did you enjoy? | `answers.most_enjoyable` | 1000 |
| 4. Was there a moment where the game did something different from what you expected? What happened? | `answers.expectation_gap` | 1000 |
| 5. If you could change one thing, what would it be? | `answers.one_change` | 500 |
| 6. Anything else you want to tell us? | `answers.anything_else` | 1500 |

## Part E: Quote permission (tester fills in)

| Question | Your answer | Schema field |
| --- | --- | --- |
| May we quote short bits of your answers in public notes about Echelon? Quotes are anonymous and credited only by tester ID, or not at all. | ☐ Yes ☐ No | `consent_to_quote` (required, `true` / `false`) |

You can change this answer within 30 days by telling the facilitator.

---

## Notes for whoever processes the forms

- The schema sets `additionalProperties: false` at every level. A form with an extra field, such as a name someone added, will fail validation. That's on purpose.
- There are two example forms in the schema's `examples` array.
- To check a file locally: `python -c "import json,jsonschema; jsonschema.validate(json.load(open('form.json')), json.load(open('docs/community/playtest/feedback-form.schema.json')))"` (needs `pip install jsonschema`).
- `tests/test_playtest_kit.py` checks that the category list still matches the API's `FeedbackRequest`. If the API's categories change, update the schema, this page and the GitHub issue form together.
