# UI refinement — local acceptance test

Test **only in a disposable Obsidian vault**, on the latest feature branch artifact (`main.js`, `manifest.json`, `styles.css`). No release has been published.

## Programs

- [ ] Create two sample programs. Select one as **Active**.
- [ ] The active program's Delete button is separated at the right of the same actions row and is disabled.
- [ ] Select the other program as Active; the previously active program can now be deleted.
- [ ] Deleting an inactive program shows a confirmation naming that program.
- [ ] Confirmed deletion uses Obsidian's configured trash mechanism. It removes **only the program Markdown file**; result Markdown files remain unchanged.
- [ ] Canceling the confirmation leaves the program untouched.
- [ ] The editor dialog is wider on desktop without overflowing on a narrow or mobile viewport.
- [ ] Input and select contents are visually larger than the explanatory field labels.
- [ ] Changing an existing program creates a backup in `programs/_history`.

## Workout page

- [ ] Program, workout selector and the A/B cards keep the same single-column width.
- [ ] Exercise names are visually identifiable as clickable links; click opens a **modal**.
- [ ] An existing exercise note's Markdown, including local image embeds, is rendered in the modal.
- [ ] **Edit note** opens its source in a new Obsidian tab. For an exercise without a note, the note is only created on choosing Edit.
- [ ] Both result buttons are neutral when no record is selected, with Lucide icons **above** the text.
- [ ] Saving Done fills only the Done button green. Choosing Not as planned highlights only that button amber.
- [ ] Not as planned shows a status, a reason dropdown, and optional comment. A custom reason can be entered under Other.
- [ ] After saving a custom reason, it appears in the reason dropdown next time.
- [ ] The preset reasons are translated for English, Spanish, Russian and Simplified Chinese.
- [ ] In light mode, workout cards and dropdown chevrons remain visible and distinguishable.

## Repeated result on the same day

Open Settings → **Saving another workout on the same day** (localized label). The default is Ask.

- [ ] **Ask:** when there is already a result today, selecting Done or saving a deviation asks whether to update the latest record, create a separate record or cancel. Cancel does not modify a file.
- [ ] **Update:** the latest result for that workout and local date is updated, without creating a duplicate.
- [ ] **Create:** another Markdown result file is created, leaving the existing one unchanged.
- [ ] **New record** makes a fresh attempt, but clicking that button alone does **not** write or mark a workout as completed.
- [ ] Creating a new record when the setting is Update still creates a separate result, as explicitly requested.
- [ ] Switching program or day resets the new-record draft state.
- [ ] User-local date matching works correctly across UTC offsets and after midnight.

## Scope / safety

- [ ] Review generated Markdown files; previously saved results are preserved when programs are edited or deleted.
- [ ] Check UI in Obsidian dark and light themes, on desktop and narrow-width layouts.
- [ ] No built-in AI chat, automatic external requests or release workflow is enabled.

If an item fails, document the exact click path, relevant `data.json` setting values **excluding personal/health data**, OS, Obsidian version, and a screenshot or console error.
