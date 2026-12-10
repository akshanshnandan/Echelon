# Bug report template

Copy this into a GitHub issue (or use the **Bug report** issue form, which asks the same things). One bug per report, please.

> [!CAUTION]
> **Privacy reminder:** GitHub issues are public. Don't include your email, real name, phone number, IP address, home address, or screenshots that show other tabs, chats or notifications. If you're a playtester, you can mention your tester ID (like `T05`), but you don't have to. If the bug is a security or privacy problem, don't describe it in a public issue. Open a short issue asking for a private way to send the details.

---

```markdown
### Summary
<!-- One sentence: what went wrong? -->

### Where in the game
<!-- Main menu / Quick Battle / Custom Battle / Field Training / Field Manual /
     AI Arena / Replays / AI Research / Multiplayer (private room) / Other -->

### Steps to reproduce
1.
2.
3.

### Expected
<!-- What did you think would happen? -->

### Actual
<!-- What happened instead? Include any error text exactly as shown. -->

### How often
<!-- Every time / Sometimes (about how often?) / Happened once -->

### Severity
<!-- S1 Blocker / S2 Major / S3 Minor / S4 Cosmetic (see definitions below) -->

### Build
<!-- playechelon.org + date (YYYY-MM-DD), or the commit SHA if you ran it locally -->

### Browser and device
- Browser + version:
- Device (desktop / laptop / tablet / phone) and OS:
- Input (mouse + keyboard / trackpad / touch):

### Replay file or seed (if you have one)
<!-- Field Command: "Download Replay" on the end-of-battle screen.
     Multiplayer: "Download verified replay".
     Custom Battle: the "Map seed" value, if one was shown.
     Attach the file (zip it if GitHub won't accept the file type).
     Check it doesn't include anything personal, such as an army name you typed. -->

### Screenshot or video (optional)
<!-- Crop out anything personal first. -->

### Anything else
```

---

## Severity definitions

| Level | Name | Meaning | Examples |
| --- | --- | --- | --- |
| **S1** | Blocker | You can't play, or something is seriously wrong with data or safety. No workaround. | Page won't load; Quick Battle never starts; battle freezes every time; a crash that loses a multiplayer match for both players; personal data showing up where it shouldn't (report privately) |
| **S2** | Major | A main feature is broken or gives the wrong result, but you can still play other parts or there's an awkward workaround. | Orders ignored for one unit type; replay won't open; after-action report shows the wrong winner; can't join a private room from the invite link |
| **S3** | Minor | Something works but is wrong, confusing or annoying in a way that doesn't stop you. | Tooltip shows the wrong number; minimap click lands slightly off; a button doesn't respond to keyboard focus |
| **S4** | Cosmetic | Looks wrong but doesn't affect play. | Text overlapping on a small screen; typo; misaligned icon; a sound playing at the wrong volume |

If you're not sure, pick the lower number (more severe) and say why. A maintainer can always adjust it.

## Tips for a useful report

- **Steps beat descriptions.** "1. Quick Battle 2. Select all 3. Press R and click behind the line → nothing happens" is far easier to fix than "retreat is broken".
- **The replay is gold.** Echelon's battle engine is deterministic, so a replay file (or a seed plus your steps) often lets us see exactly what you saw.
- **Check for duplicates** in the existing issues first. If yours is already there, add your build, browser and device as a comment.
- **Usability feedback** ("I couldn't find how to retreat") is welcome too, but use the **Playtest feedback** form for that instead of a bug report.
