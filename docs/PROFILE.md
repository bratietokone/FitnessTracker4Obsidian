# Profile — local data foundation

The approved settings layout uses native Obsidian pages. The existing workspace Profile and its exports remain operational until the new editor and the AI exchange integration are ready and have been checked in Obsidian.

## Data model

- All profile fields are optional; empty strings and an empty goals list represent unanswered fields.
- Name and birth date are local-only structured properties. Age is derived on the local calendar date at export; no raw birth date or name is exported by the structured projection. A February 29 birthday advances on March 1 in non-leap years.
- Goals support several values, an optional priority selected from those values, and free-form details. A goal list does not replace the free-form legacy text.
- Training level is optional (beginner, intermediate, advanced); experience, schedule and preferences have dedicated free-form details.
- Health information is voluntary and separate. The export projection includes this field only when explicitly requested for that export; consent is not persisted in the profile.
- The old equipment text is retained until the equipment editor is available. Measurements and equipment inventory are separate future data models, not properties of the current profile.

The projection cannot identify personal or sensitive information manually entered into other free-form fields. The future export UI must continue to communicate what is included and ask for explicit consent. Markdown storage is not encryption and is subject to the user's vault sync, sharing and backup settings.

## Native note storage

The planned default folder is `Fitness/profile`, with a single `profile.md` note containing a versioned `fitness-profile` JSON block in Markdown. The storage class accepts a vault-relative folder provider. Neither the editor nor a new storage setting is wired in by this foundation step.

Opening the profile is read-only. If the note is absent, it produces a draft from the six legacy `aiContext` fields without changing the vault or deleting those settings. Saving the draft explicitly creates the local note. Existing notes are read as the source of truth by the storage class and written using an optimistic snapshot check and `Vault.process`. An unsafe path, case-insensitive path collision, changed note or invalid/unknown schema aborts the write. Updates preserve Markdown outside the managed block. No note or directory is created merely by opening or cancelling the editor.

Before enabling the new storage location in the UI, the next integration must define how to handle moving an existing profile note, avoid silently reusing stale legacy data, and replace the old workspace editor and export source together. All four locales will use concise field descriptions and optional examples. Actual AI package format integration and consent regression tests are required before AI trials.
