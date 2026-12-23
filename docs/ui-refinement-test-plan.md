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

- [ ] Program and workout selector share a single neutral card; the borderless native program selector shows the selected title and cycle length. Keyboard and mouse selection work. The workout heading, required/optional cards and result actions follow in the same single column.
- [ ] The result heading explicitly shows Not recorded or the actual saved status; a fresh separate record draft is not represented as saved. Open note and Record another workout appear as quiet secondary actions below the result buttons.
- [ ] Five desktop destinations use Lucide icons and an accent underline. At pane widths of 480 px or less, three primary destinations and More stay in one row. More reveals AI and Profile as two accessible actions below the row, highlights when either is active, and collapses after selection or Escape. Widening restores all five destinations. Full localized labels stay readable.
- [ ] Required and optional blocks use neutral surfaces, compact title/icon and a numeric count with accessible full label. Required starts open; optional starts closed. Explanations are available as tooltips instead of repeated body paragraphs.
- [ ] Exercise rows show a readable name, prescription and accent info affordance, without duplicate activity icons. The entire row opens the exercise modal.
- [ ] Empty recovery days show a compact recovery card. Existing recovery result behavior is unchanged.
- [ ] Test both themes and narrow panes; status coloring remains exclusive and textual labels remain legible.
- [ ] Compact desktop typography and smaller icons do not reduce important touch targets below 44 CSS px. Check 390 and 320 px actual pane widths, including narrow desktop split panes. Navigation uses the More disclosure, the day cycle remains one row (scroll if needed), result buttons stack at 340 px and below, and there is no horizontal page overflow. Native program selection remains at least 16 px on narrow panes/mobile.
- [ ] Desktop narrow-pane E2E is a layout check, not Android/iOS certification; verify real mobile touch, keyboard, scrolling, dialogs and both themes separately before release.
- [ ] Exercise rows are visually identifiable by their accent info icon; clicking the name or anywhere in the row opens a **modal**.
- [ ] An existing exercise note's Markdown, including local image embeds, is rendered in the modal.
- [ ] **Edit note** opens its source in a new Obsidian tab. For an exercise without a note, the note is only created on choosing Edit.
- [ ] Both result buttons are neutral when no record is selected, with Lucide icons alongside the text (wrapping only when needed in narrow panes).
- [ ] Saving Done highlights only the Done button in green. Choosing Not as planned highlights only that button in amber.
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

## Dynamic day cycle and one-row tiles

- [ ] The day selector stays in one row when the program contains 3, 6 and 8 days.
- [ ] All day numbers remain readable even when the pane is narrow; titles disappear when they no longer fit. Hover/focus exposes the full day title.
- [ ] A very large program may require horizontal scrolling instead of clipping the numbers; never wrap onto a second row.
- [ ] Open a program for the first time: it uses the local date as the cycle's day 1 anchor.
- [ ] In Programs, expand the per-program cycle setting and choose a historical day-1 start date.
- [ ] Open Trainings: the automatically highlighted tile matches `(local calendar days since anchor) mod number of program days`.
- [ ] Programs of different lengths, e.g. 3 vs 8 days, use their own counts and independent anchors.
- [ ] Changing the program's number of days immediately changes the cycle modulo without resetting its anchor or rewriting results.
- [ ] A recovery day explicitly included in the program is counted as a day of the cycle.
- [ ] Manually selecting a tile overrides the automatic choice for the current calendar day, without changing the cycle anchor.
- [ ] At next local calendar day / after reopening the plugin, automatic day selection is computed again.
- [ ] Check the dates around a daylight-saving transition; counting must follow local calendar dates, not elapsed hours.

**Scope note:** This is a repeated *calendar-day* program cycle. If someone needs fixed weekdays, alternating work shifts, or rest days not represented in their plan, those require a separately defined scheduling mode. Do not silently assume that a three-workout program means Monday/Wednesday/Friday.

## Recent desktop layout regression

At f99a1ba, CI 49400906649 passed and the maintainer's installed Obsidian 1.15.1 E2E run passed 9/9 (5.02 s total). Narrow pane checks at 390 and 320 px passed. At 5e36cbd, CI 49402576881 passed and all 10/10 E2E tests passed on installed Obsidian 1.15.1 (4.40 s total), including compact navigation and exercise modal. The maintainer accepted the workout visual direction on 2026-12-14.

## Shared visual standard (accepted workout screen, extended to other tabs)

Use compact inherited typography, small Lucide icons, neutral rounded surfaces, semantic accent and status colors, and restrained borders. Use native controls, responsive pane-width layouts, and preserve the existing workflow. No external UI library or dependencies.

- [ ] Programs: independent cards, clear active-state action, compact creation actions, cycle controls and protected deletion.
- [ ] Progress: four existing outcome counts, program selector, collapsed journal with readable rows. No new calculations, period filters or measurement charts in this visual pass.
- [ ] AI: clear export/import cards, labeled native selects, explicit consent, neutral review panel and existing confirmation workflow.
- [ ] Profile: training context and optional health fields separate; clearly explain export scope.
- [ ] Check the four pages in both themes and at 700, 390 and 320 CSS px, including long names and touch targets. New E2E test covers desktop and narrow-pane layout; actual mobile verification remains open.

## Native select popup regression

At 3655644, CI 49403926397 passed and installed Obsidian 1.15.1 E2E passed 11/11 (4.87 s). The maintainer accepted the other screen visuals except for a light native program dropdown with light text in the dark theme on Progress. Apply the same explicit option foreground and opaque background to all workspace and editor selectors. The new automated check compares computed option colors and color-scheme in Training, Progress and AI under both theme classes. It does not capture the OS-native popup.

- [ ] Open the program dropdown with at least two programs in dark and light themes on Linux, on Training and Progress. Both selected and unselected options must be legible.
- [ ] Check the AI mode/language selectors and the deviation reason dropdown in both themes. Keep the integrated, transparent appearance of closed program selectors.

At d2e3d91, CI 49405068976 and installed Obsidian 1.15.1 E2E (11/11, 5.26 s) passed. Maintainer confirmed native popup and remaining visuals are OK. Real mobile QA remains open. See development plan for the approved first progress increment; visual and functional acceptance of that increment is pending.

## Shared action ordering and AI report review (2026-12-16)

- Primary action precedes Cancel in DOM and visual order; Cancel is rightmost (last/bottom if wrapped). Existing program/exercise editors, delete confirmations, exercise preview and same-day dialog already follow this order.
- Disabled buttons use neutral theme colors, including primary and danger actions. Verify both themes.
- Report-only review: direct Save report, destination visible, disabled for invalid folder; no checkbox. Mixed review: optional unchecked report choice, file count includes selected report.
- Source disclosure closes after successful review; reopening allows edits, which invalidate review; Cancel reopens the original source without losing input. Formatted report preview never loads external resources or executes active syntax. Check desktop, narrow panes, and both themes.

## Equipment settings (characteristic editor)

- [ ] In Settings → Equipment, add Dumbbells. The bounded form scrolls its contents independently of the action/status bar, following the profile editor. The add/edit heading, category/type, name and characteristics remain clearly separated.
- [ ] On desktop, simple characteristics use two columns with labels above controls when the editor is at least 460 px wide, and one column at narrower widths. Notes, range/step, stock and list controls have the full available width; general notes appear after the item-specific characteristics. Unit and subfield captions align left; a fixed unit or compact unit selector appears beside its scalar value. Add a pull-up bar: brand and model are absent by default; they remain available for machines such as treadmills and for existing recorded values.
- [ ] Choose range with step, fill 0.5 / 6 / 0.5 and select kg. Verify all numeric fields, units and labels remain visible. Switch configurations, verify hidden values are retained and invalid drafts block saving.
- [ ] Save/Continue is followed by Cancel, aligned on the right, with a persistent status and action bar. Cancel does not write any data; Save persists the validated draft. Scroll to the last field and verify the footer stays in place, outside the content bounds; the complete notes input is reachable.
- [ ] Check desktop light and dark themes, all four interface languages and native settings widths of 240, 300, 390 and 540 px. Stock/range rows reflow, touch controls remain usable, and there is no horizontal clipping or overflow. Actual mobile touch/keyboard/scrolling still requires real mobile acceptance.


## Custom equipment catalog

- [ ] Settings → Equipment catalog. Opening the page and cancelling a new entry does not create the catalog note. Create a custom category, type, unit, numeric field and choice field. Assign the fields to the type; save, reopen, confirm stable IDs and localized navigation.
- [ ] Test all field value formats, optional description, numeric bounds (decimal comma or point), allowed units, option label changes, and conditions. Add definitions for the global scope and locations, and additional units to an existing numeric field. Check scope-specific field lists in the equipment editor.
- [ ] Create an item of the new type and record a custom value. Renaming a definition preserves the stored value and ID. Tightening a bound beyond that value, removing its assigned field, removing a used choice/unit, deleting a referenced type/category, or changing an assigned unit dimension is blocked with no data loss. Confirm unused definition deletion separately.
- [ ] Assign Weight configuration plus Diameter to the built-in Lifting belt, save, reopen, confirm all mode-dependent fields are present and visible in the item editor when their mode is selected. Verify adding a custom conditional field includes missing controllers, and removing a needed controller blocks Save before attempting a write. Verify concise localized guidance at the top of the catalog and each subsection, with catalog count/editing notes below the respective menus and lists. Check both unit pickers: choosing a dimension filters the unit list, switching dimensions resets the unit, fixed and selected units cannot be duplicated, and mixed dimensions remain allowed.
- [ ] Verify explicit Save/Cancel, clean drafts, failed validation retaining draft values and disabling Save, localized warnings with collapsed technical details, and stale saves requiring reload. Confirm only `custom-catalog.md` is written when editing definitions.
- [ ] In both themes and all four locales (including narrow windows), compare with the equipment/profile editor: readable labels, large enough controls, compact unit picker, no horizontal overflow, one vertical form scrollbar in the native settings viewport, and a fixed nonoverlapping action bar. Verify keyboard/mobile behavior in actual Obsidian.

## Shared dropdowns

- [ ] In Settings, Training, Progress, Library, AI exchange and catalog editors, open long and short single-select lists in both themes. The opened list uses the plugin theme, is bounded to 300 px and the available viewport, shows the current selection, and does not create outer scrolling. Check a selector near the lower window edge.
- [ ] Validate mouse/touch selection, keyboard arrows, Home/End, Page Up/Down, typeahead, Enter, Escape and Tab; confirm opening or cancelling does not change values. Confirm disabled/hidden options cannot be selected, dynamic options are rebuilt correctly, and closing or navigating away removes the menu. In native settings, Escape closes only the open list and restores focus. With the list closed, native Back and keyboard behavior must be unchanged (Escape on a focused closed select need not navigate back). Verify the temporary keyboard scope is released after closing, selecting an option, clicking outside, saving/rebuilding a form, or disabling the plugin.

## Inventory management and profile review (stage 5)

- [ ] Settings → Equipment: create two different items, search by name or localized type, filter by category, clear the filter. Distinct actions for edit and delete. Delete requires confirmation; a shared resource with incoming links lists the referring items and cannot be deleted until those links are removed.
- [ ] Expand Additional characteristics and links, add Diameter to one item and select its unit and value. Add a capability type; verify the new characteristic fields and previously entered raw values remain intact. Remove a populated or invalid characteristic; the operation must be refused with a localized explanation. Clear values before removing and verify Save/Cancel and persisted IDs.
- [ ] Link an existing shared resource, check self/cyclic links are excluded, choose availability and (if locations already exist) a location. Reopen and verify links persist without creating extra physical inventory. With no locations, the picker is empty and explains why.
- [ ] Review equipment from profile: exact legacy text is shown, existing items are read-only, additions are drafts until Confirm review. Cancel after a draft addition and verify the inventory/profile are unchanged. Reopen, confirm and verify additions/history are recorded only once, original profile untouched. An unchanged reviewed source does not open a second review.
- [ ] Check the expanded section, long names, reference warnings and review text in narrow widths and both themes, all four interface languages; dropdowns must use the existing styled list and the action bar must remain separate from scrolling content.
