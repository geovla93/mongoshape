# Split and rename the Collection implementation

Status: resolved
Type: task
Blocked by: none

Implement the [spec](../spec.md) and compare the published declarations and full test suite with the baseline.

## Answer

Split the 2,573-line implementation into 12 modules under `src/collection/`. The largest source file has 368 lines. Updated the glossary and renamed the private definition class, collection type and factory.

`pnpm check`, `pnpm build`, `git diff --check` and all 132 unchanged tests passed. All 145 statements in the generated declaration file matched the baseline after accounting for the internal renames and statement placement. No circular imports were found. The temporary MongoDB replica set was removed.

## Comments

All 132 tests passed before the refactor on a temporary MongoDB 8.0.40 replica set.
