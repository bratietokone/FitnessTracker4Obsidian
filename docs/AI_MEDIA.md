# AI media exchange — approved design

Approved after PR #4 visual/functional acceptance (2026-12-15/16). This document records the design, not a claim that every feature is implemented.

## User workflow
- Keep pasted Markdown and .md/.txt imports. ZIP is an optional transport containing the same canonical Markdown v2 response.md and explicitly referenced image attachments. No new response schema, direct AI API, network transfer or extra primary tab.
- The response archive contains root response.md and attachments/. Technical archive names are portable ASCII. The plugin chooses actual local vault paths; archive paths never control vault writes.
- One main image per exercise, plus any number of inline images in the Markdown description. No artificial per-card image count limit or separate gallery. Archive limits are independent of native note content.
- Extend the exercise editor: insert image at cursor in description, choose a local vault image or upload a file; keep main-image controls. Preserve ordinary Obsidian Markdown editing.
- Accept JPEG/JPG, PNG, WebP, GIF (including animations). AVIF follows compatibility checks. SVG and BMP excluded from automated exchange for now; existing manual image workflow unchanged.
- Create cards with proposed images only after confirmation; for existing cards retain the existing main image by default, show comparison and explicit add/replace decision. Missing image fields do not change existing image. Preserve unrelated properties, stable IDs and history. Never delete old files automatically. Reuse identical local image bytes by content hash, scoped to approved storage; verify actual equality before reuse. No automatic orphan cleanup.
- Preview compact thumbnails with expandable detail, side-by-side comparison when space permits, stacked on narrow panes. Use existing theme-native UI, localized labels (en/es/ru/zh-CN), Cancel last/right, disabled controls neutral. Show file count/size and actual destination. No writes before confirmation; one-use review; revalidate destinations and original files; report partial completed paths on failure.

## Export
Library none/short/full as already approved. Independent opt-in images off by default, enabled only when library included, regardless of short/full. Include only explicitly associated supported local images; no arbitrary vault attachments or remote fetch. Show actual image count, combined bytes and omitted/unsupported items. Rewrite only exported image references, never source notes; technical names and mapping must be deterministic and unambiguous. Preserve existing per-export health consent and task defaults.

## Approved exchange limits
- Compressed ZIP: 100 MiB.
- Total inflated bytes: 150 MiB.
- Single image: 10 MiB.
- Image dimensions: 16 megapixels (also bound animated-frame decoding resources before preview).
- Attachments: 200.
- Markdown response: 1 MiB.

Enforce declared and actual inflated limits during extraction, CRC/structure checks, allowed entry names/types, duplicate/case collisions, no traversal, nested archives, encrypted entries, symlinks, unsupported methods or filesystem extraction. Validate actual image format, dimensions and decoding safety, and resolve only explicit references before enabling preview or saving. Do not fetch URLs. Unreferenced or missing attachments need explicit validation policy; fail closed rather than silently save unreviewed content. Inert preview is not a security guarantee for normal Obsidian rendering after saving.

## Implementation stages
1. Bounded ZIP transport reader and hostile archive tests, pure in-memory module.
2. Actual image format/dimension validation and response v2 media reference model, including inline image references and missing/unreferenced attachments.
3. Confirmed import storage/deduplication and conflict decisions.
4. UI integration, safe preview and localized comparison, real Obsidian E2E.
5. Export selected library images with actual inventory.
6. Extend exercise editor for inline image insertion; verify desktop/narrow panes, both themes, and real mobile compatibility separately.
7. Test complete exchange with real AI after profile is filled.

First increment decisions: flat attachments directory (portable single filenames), optional empty directory entry, ordinary single-disk ZIP (STORE/DEFLATE), ASCII names, no ZIP64, no encrypted or self-extracting archives; reject extreme compression ratio over 1000:1 for entries larger than 1 MiB. No new dependency; reuse pinned fflate streaming Inflate. Archive reader only validates transport and extension allowlist; actual image inspection and reference binding remain mandatory before exposing ZIP import. No changes to the existing text-only import or UI yet.

## Structural media inspection increment

Transport-validated entries are now inspected by format-specific pure functions before any browser decoder. Check actual signatures, basic container boundaries, canvas dimensions, frame rectangles and animation budgets for JPEG, PNG, GIF and WebP (including animated GIF/WebP). Technical conservative limits: 16,384 px per side, 300 frames, and 128 million cumulative canvas pixels per animation. JPEG supports ordinary 8-bit sequential/progressive frames; animated PNG is refused for now, AVIF still deferred. Structural inspection is not pixel decoding, complete format conformance or a security guarantee: compressed image streams and metadata may still be invalid. A separate bounded decoder/preview policy and reference binding remain mandatory before exposing ZIP import. Tests use independently generated synthetic images and malformed fixtures. Existing native image workflow unchanged.

Format references: https://www.w3.org/TR/png/ and https://developers.google.com/speed/webp/docs/riff_container .

## v2 media reference contract (binding increment)

An archive response uses exactly the same v2 frontmatter and task blocks. A create/update exercise proposal may contain optional `image: attachments/push.png` for the main image; omission means leave unchanged for updates. No empty value, vault path, URL, deletion operation or automatic replacement. An image-only update is valid as a pending proposal.

Additional images use standard Markdown `![localized alt](attachments/step.png)` on their own line within the description. This intentionally narrow exchange grammar excludes wiki embeds, reference-style images, HTML resource elements, URLs, nested directories, inline images mixed with other text, and ambiguous references inside code fences. Native note editing is not restricted by this exchange convention. Preserve the description and exact expression offsets for later conversion to safe local references, not global text replacement. Repeated references may share one attachment; the same file may be used in several cards. Exact case-sensitive archive names are required. Reject missing or unreferenced attachments, and reserved archive paths outside the exercise image/description. Plain Markdown import continues to reject image fields and unresolved archive image expressions; unrelated native Markdown syntax is unchanged.

The read-only binding module combines the structural archive inspector with the shared v2 parser, but keeps unresolved media proposals distinct from native AiResponse/ExerciseCard. No temporary path may be used as a vault image property. Actual pixel decoding, reviewed choices, hash reuse, local path rewriting and UI remain separate steps. Export instructions will advertise the extended contract only when the import path is fully integrated.

## Media selection and storage primitives

The existing card/program review engine receives a text projection; unresolved image paths are kept separately. A new card defaults to accepting its main image, while an update defaults to retaining its existing main image (including no image); explicit use selects the proposed image. Inline images are part of an explicitly accepted description. Reuse/skip decisions select no media; declining an image-only update produces no card write. Convert accepted inline expressions to standard relative Markdown image links with preserved alt text based on the actual reviewed card path, and the cover to a vault-local wiki reference. No global text replacement. Reuse identical SHA-256 and exact bytes from direct managed attachments only (including previously manually saved portable filenames); same bytes across cards/archives are written once, other vault locations are not scanned. Web Crypto only, no Node runtime APIs. Existing attachment names are never overwritten/deleted; writes use the existing repository's generated names. Fail closed for changed destination or reused file; report partial completed paths. The current storage primitive assumes already confirmed and decoded selections; no UI/coordinator invokes it yet. Integration must keep the original snapshot/preflight and single-use review checks before any attachment write and report attachment paths with other partial writes. Link-sensitive folder names containing #, brackets or pipe are refused for this transport; native workflows remain unchanged. Actual browser decoding and mobile compatibility remain pending.

## Confirmed coordinator integration

Media and text imports now use the same snapshot, destination preflight, single-use confirmation and repository busy guard. The ZIP entry point requires a trusted application verifier for every attachment before review; the real browser implementation is still pending. Archive bytes and unresolved proposals are private to the session; preview receives a copy of one attachment and public review metadata is separate. Prevalidate selected local link transformations using temporary in-memory placeholder paths before writing anything. Store selected media first; recheck original note paths, content, folders and destination collisions after binary writes; resolve actual local links and write cards, program and report through the shared coordinator. Completed binary paths are included in partial failure reporting; no blind deletion or rollback. Existing text-only workflow and result shape remain compatible (optional attachment lists only when applicable). A rename now invalidates either review even if the TFile object is reused. Tests use a fake verifier and vault; no actual browser decode, UI or ZIP import entry point exposed to the user yet.

## Browser decoder and thumbnail increment

A window-scoped trusted verifier now re-inspects bytes and uses WebCodecs ImageDecoder when supported. Verify frame count and decode all frames sequentially, check completeness and dimensions, close each frame and decoder. For a still image only, use createImageBitmap if ImageDecoder is unavailable/does not support the MIME type. Never silently accept a first-frame-only check for animation; unsupported device fails closed. JPEG orientation may swap width/height. Static thumbnails use createImageBitmap and a canvas to encode PNG with maximum 320 px edge, preserving aspect ratio and avoiding upscaling. No archive markup/URLs used; no persistent thumbnail file or URL ownership in the decoder. Caller will create/revoke transient preview URLs and decode previews lazily. Unit tests use fake browser adapters; actual Obsidian Chromium and mobile codec availability, real animated frames and thumbnail rendering require E2E/manual verification. Browser decoding and structural checks reduce risk but do not guarantee decoder security. References: https://developer.mozilla.org/en-US/docs/Web/API/ImageDecoder and https://developer.mozilla.org/en-US/docs/Web/API/ImageDecoder/decode . No ZIP UI enabled yet.

## ZIP import UI integration

The existing AI input accepts Markdown/text or ZIP, retains the selected archive for re-review after Cancel, clears it on editing text, validates before opening the same review, and discards stale review sessions. One preparation at a time; cancel/edit/navigation invalidates pending completions. No storage before confirmation. Media controls are shown only for proposed images, with explicit keep/use cover selection enabled only for selected card writes, inline-image note, actual destination and selected attachment count/bytes before deduplication. Static proposed thumbnails are generated lazily on expanding the media section and encoded as bounded PNG data URLs; current images resolve only to user-owned local vault files. No active Markdown or remote archive resources in preview. Attachment counts on completion report created/reused files. All four locales; responsive neutral surfaces, Cancel last. Response spec now describes optional ZIP output. E2E uses a genuine PNG and animated GIF in an independently generated STORE ZIP, exercises cancellation, selection, decoding/preview and exact deduplicated storage. CI does not launch Obsidian; actual desktop/mobile validation remains pending. AVIF/APNG remain deferred. Export image inclusion and inline editor follow after acceptance.

### Desktop preview correction

Obsidian 1.15.1 E2E at 1268286 passed 17/18 scenarios. The new ZIP test reached review and generated three PNG thumbnail URLs, but timed out on image load. Failure DOM and screenshot indicate redundant viewport lazy loading after the disclosure had already expanded. Generated thumbnails now load eagerly only after expansion; generation remains sequential and bounded. Add a visible fallback for image load failure and detailed E2E state on timeout without relaxing dimension checks or timeout. Existing local-image behavior remains unchanged. Real E2E retest pending.
