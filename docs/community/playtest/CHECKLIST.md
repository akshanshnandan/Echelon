# Facilitator checklist

Use this with the [PLAYTEST-SCRIPT](PLAYTEST-SCRIPT.md). Print it or copy it into your private notes for each session.

## Before the session

### Build and version
- [ ] Decide what's being tested and write it down exactly. This goes in the `build` field of the form.
  - Public site: `playechelon.org YYYY-MM-DD` (the date you tested, since the site can change between days).
  - Local build: the short commit SHA from `git rev-parse --short HEAD`, plus the branch name in your private notes.
- [ ] Use the same build for the whole round of sessions if you can. If it changes partway through, write down which tester IDs were on which build.
- [ ] Do a full dry run yourself on that build: Quick Battle → orders → end screen → **Watch Replay** → **AI Arena**. If any step is broken, fix it or take it out of the script before inviting anyone.
- [ ] If you're running Task 6, create and join a **private multiplayer room** from two browsers on that build. If it doesn't work, mark Task 6 as `skipped` for everyone in this round.

### Browser and device matrix
Try to spread testers across this table over a round. You don't need every cell. Just note which ones you covered.

| Device | Input | Browsers to aim for |
| --- | --- | --- |
| Desktop / laptop (Windows) | Mouse + keyboard | Chrome, Edge, Firefox |
| Laptop (macOS) | Trackpad | Safari, Chrome |
| Laptop (any) | Trackpad only, no mouse | Any |
| Tablet (iPad / Android) | Touch | Safari, Chrome |
| Phone (iOS / Android) | Touch | Safari, Chrome, Samsung Internet |

- [ ] Record browser family, browser version (if the tester is happy to check), device type and input method for every session.
- [ ] Note screen size roughly (small laptop / large monitor / phone). Don't record device serials, account names or anything else that identifies the device.

### Privacy setup
- [ ] Assign the next free tester ID: `T01`, `T02`, … (`T100`+ once you pass 99). IDs are never reused.
- [ ] If you need to contact testers (scheduling, a follow-up), keep that **ID ↔ contact** list in one private place that only the facilitator can see. It is never stored in the repo, the notes, the form, or an issue.
- [ ] Session notes, forms and any recordings use the tester ID only. No names, emails, usernames, phone numbers or photos of people.
- [ ] Screen-recording software is **off** by default. Only turn it on after the tester says yes in the consent step.
- [ ] Close or hide other tabs, chat apps and notifications on the test machine, so the tester's and your personal info doesn't end up in notes or recordings.
- [ ] If you're using your own device, use a fresh browser profile or private window so the tester doesn't see your history, and so the game doesn't pick up saved armies or replays from earlier sessions.
- [ ] Have a blank copy of the [feedback form](FEEDBACK-FORM.md) ready.
- [ ] This kit is for testers aged 18+.

### Logistics
- [ ] 45-minute slot plus 15 minutes for writing up.
- [ ] Remote sessions: send the tester the link to the build and nothing else. They share their screen only if they agreed to recording or live viewing.
- [ ] Have the [bug report template](BUG-REPORT-TEMPLATE.md) open for anything you spot.

## During the session

- [ ] Read the intro and consent wording as written. Record: consent to continue (must be yes), recording yes/no.
- [ ] Start a timer for each task. Write down the time when they first get stuck and when you step in, if you do.
- [ ] Write what they **do and say**, not what you think they feel. Write "Hovered over Charge for 10 s, said 'not sure what this does'", not "Confused by Charge".
- [ ] Mark each task: `completed` / `completed_with_help` / `not_completed` / `skipped`.
- [ ] Write down any hint you gave, word for word.
- [ ] Note bugs as they happen: time, what was on screen, what they did just before. If you can, download the replay at the end of that battle (**Download Replay** on the end screen), or write down the **Map seed** if it was a Custom Battle with a seed shown.
- [ ] Park the tester's questions. Write them down and answer them in the debrief.
- [ ] If the tester types something personal anywhere (an army name, a chat box, the form), don't copy it into your notes.
- [ ] If the tester seems uncomfortable or wants to stop, stop. Thank them. Partial data is still fine to keep if they agree.

## After the session

### Straight away (within the hour)
- [ ] Fill in the facilitator parts of the form (task completion, notes) and check that the tester filled in theirs.
- [ ] Check the form against the [schema](feedback-form.schema.json). `tester_id` must look like `T01`, and there are no extra fields.
- [ ] Scrub the notes once more for names, emails, handles, faces or anything else identifying. Remove it if you find any.
- [ ] Turn recording off and move any recording to private storage. Never put it in the repo or a public issue.
- [ ] Clear the test browser profile if it's a shared machine.

### Data handling and deletion
- [ ] Completed forms and raw notes are kept **privately**, outside the public repo. Only aggregated findings and quotes from testers with `consent_to_quote: true` may go into public docs or issues, and quotes are credited by tester ID or not at all.
- [ ] Recordings are deleted within **30 days** of the session, or sooner once the notes are written up.
- [ ] Raw notes and forms are deleted within **90 days** of the end of the playtest round, once findings are summarised.
- [ ] The ID ↔ contact list is deleted when the round ends and no more follow-ups are planned.
- [ ] If a tester asks for their data to be removed or changed (including taking back quote permission), do it within 7 days and confirm with them. Then remove their quotes from any public notes too.
- [ ] Write down the deletion dates in your private notes so you actually do it.

### Issue triage
For each problem you noticed:

1. [ ] **Search first.** Check existing GitHub issues so you don't file duplicates. If one exists, add a comment with the build, browser and device (no tester details).
2. [ ] **File it** with the [bug report template](BUG-REPORT-TEMPLATE.md) or the GitHub "Bug report" form. Use the tester ID only if it's useful ("seen with T04 and T07"). Never use a name.
3. [ ] **Set severity** using the definitions in the bug template (S1 blocker → S4 cosmetic).
4. [ ] **Tag the area**: Quick Battle, Custom Battle, Field Training / Field Manual, AI Arena, Replays, AI Research, Multiplayer, or site/menu.
5. [ ] **Usability findings aren't bugs.** "3 of 5 testers didn't find Retreat" goes in the round summary or a "Playtest feedback" issue, not a bug report, unless something is actually broken.
6. [ ] **Don't file security or privacy problems publicly.** Open a short issue asking the maintainer for a private way to send the details, without describing the problem.
7. [ ] **Round summary.** After all sessions, write a short summary: build(s), device mix, task completion counts, top problems by frequency × severity, and quotes (consented only).
