# Profile — local data foundation

The approved settings layout uses native Obsidian pages. The native Profile settings page is the editor. The existing workspace Profile remains as a read-only review and export view until the new editor and AI exchange integration have been checked in Obsidian.

## Data model

- All profile fields are optional; empty strings and an empty goals list represent unanswered fields.
- Name and birth date are local-only structured properties. Age is derived on the local calendar date at export; no raw birth date or name is exported by the structured projection. A February 29 birthday advances on March 1 in non-leap years.
- Sex and height in centimeters are optional. Both are included in structured AI context only when the profile is selected. Height requires a finite positive value. Older v1 notes without both fields are read with empty defaults; unknown schemas are rejected.
- Goals support several values, an optional priority selected from those values, and free-form details. A goal list does not replace the free-form legacy text.
- Training level is optional (beginner, intermediate, advanced); experience, schedule and preferences have dedicated free-form details.
- Health information is voluntary and separate. The export projection includes this field only when explicitly requested for that export; consent is not persisted in the profile.
- The old equipment text is retained until the equipment editor is available. Measurements and equipment inventory are separate future data models, not properties of the current profile.

The projection cannot identify personal or sensitive information manually entered into other free-form fields. The future export UI must continue to communicate what is included and ask for explicit consent. Markdown storage is not encryption and is subject to the user's vault sync, sharing and backup settings.

## Native note storage

The default folder is `Fitness/profile`, with a single `profile.md` note containing a versioned `fitness-profile` JSON block in Markdown. The storage class accepts a vault-relative folder provider. The editor uses this fixed location in this iteration; the configurable storage folder and move workflow are deferred.

Opening the profile is read-only. If the note is absent, it produces a draft from the six legacy `aiContext` fields without changing the vault or deleting those settings. Saving the draft explicitly creates the local note. On successful save the plugin persists a migration marker and retains the original legacy context as a recovery copy. If the note is missing after migration, loading or exporting a selected profile fails rather than reverting silently to stale data. Existing notes are read as the source of truth by the storage class and written using an optimistic snapshot check and `Vault.process`. An unsafe path, case-insensitive path collision, changed note or invalid/unknown schema aborts the write. Updates preserve Markdown outside the managed block. No note or directory is created merely by opening or cancelling the editor.

The new editor has localized persistent descriptions and explicit Save/Cancel. Cancel rereads the snapshot without mutating the vault. The workspace view and AI package read the same profile store; the standalone export never includes health, and package export only includes health with per-export consent. Before deleting the review tab or enabling custom profile location, verify desktop and mobile layout, migration, and real AI export in Obsidian. No network transfer is made automatically.
