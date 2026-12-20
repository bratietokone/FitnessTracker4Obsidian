# Equipment and training locations

## Stage 1 — domain and built-in catalog

Category → equipment type → name of the user's specific item. All three are required for an inventory record; every characteristic is optional. The name is initially suggested from the localized type, remains editable user content and is never translated on a language change. Stable IDs are distinct from names. Built-in categories and types have English, Spanish, Russian and Simplified Chinese labels; custom categories/types/fields use user-provided labels. The initial catalog has 11 categories and 123 types: free weights, cardio, racks and benches, strength machines, bodyweight, elastic, functional, balance, yoga/Pilates/stretching, recovery and accessories. No "no equipment" inventory category.

The model is independent of Obsidian, storage and UI. In `src/domain/equipment/`:
- `model.ts`: versioned inventory, locations and custom-catalog contracts, characteristic kinds, conditional visibility, exercise requirement contract.
- `fields.ts` and `units.ts`: reusable optional field and unit definitions. User-defined units can be added to numeric fields without replacing existing unit IDs. Unit IDs are explicit on numeric values; do not convert by repeatedly rounding, infer units from labels, treat missing as zero, or equate percent grade with degrees. Ordinal resistance levels are not physical loads.
- `catalog.ts`: built-in categories/types with localized labels, location category suggestions and availability choices.
- `catalog-view.ts`: additive custom catalog composition and field resolution. A definition collision is an error. Field visibility is presentation only; values are not cleared when hidden.

Quantity is the number of individual units, not pairs, and weights are per unit. A fixed-weight set can record a row for each weight and its positive integer quantity. Adjustable items can have a continuous range, range with step or discrete values; no default weight/quantity or assumed pair. When fixed-weight rows exist, their quantities describe the stock (the editor must not double-count the optional total quantity). Shared plate resources are linked by item ID, not cloned or presumed simultaneously available at maximum load; feasibility calculations are later work. Multi-purpose equipment can list additional type capabilities without duplicating inventory.

Locations are separate records with a category, editable name, and optional conditions (space, ceiling height, noise, jumping, session time, weather and custom fields). The first-use choices are Home, Gym, Outdoors, Sports facility, Other, or a custom category/name; users can skip. No location, main location or equipment is created automatically. The same equipment may be linked to multiple locations or none, with optional availability. Location rename must retain IDs; deletion must not delete equipment. Warn when removing a location referenced by a program.

## Implementation sequence

1. **This stage:** model, declarative catalog and localized definitions; unit tests for IDs, references, field composition, missing values, equipment examples and optional locations. The existing profile, exercise cards, export, storage, settings and live UI are unchanged. The new modules are not yet imported into the plugin runtime.
2. Storage, validation and migration. Use configurable folder (default `Fitness/equipment`), versioned Markdown documents `inventory.md`, `locations.md` and `custom-catalog.md`; preserve unrelated prose, reject stale writes and collisions. Validate numeric values, positive integral quantities, units, range endpoints and steps, choice IDs, scope and cross references, unsupported schema versions and unknown properties without silently deleting data. Built-in catalog remains code; persist only user definitions and additions. Preserve legacy profile equipment text and let the user confirm migration; do not parse free prose automatically.
3. Generic characteristic editor (native style, optional fields, mobile, four locales).
4. Custom catalog editor; retain IDs and stored values when definitions are renamed or edited; require explicit resolution for incompatible changes.
5. Inventory editor, including multiple records per type, optional characteristics, shared resources and location links.
6. Locations editor with optional initial suggestions and no auto-selection.
7. Exercise-library integration: type-based requirements with optional minimum simultaneous quantity, required groups, alternatives, additional equipment and equipment-free flag. Preserve legacy free-form descriptions, existing cards and historical snapshots. Availability filtering remains separate from the library catalog.
8. AI export: only selected user inventory and locations, not the entire built-in catalog; allow excluding equipment and selecting all or specific locations, retain shared IDs, avoid duplicating migrated legacy text. Preserve existing per-export consent for health data. No network AI API.
9. Integrated checks in actual Obsidian, including migration, export, import, narrow layouts and all four locales.

One completed commit and one CI per stage; draft PR, no merge or release without explicit approval.
