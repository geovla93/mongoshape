# Join reshaped rows and validate returned matches

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Resolve an equality join on the originating binding](01-join-collections.md).

Use the current field map after every shape change and validate the resulting array through [nested document validation](../../../src/collection/document.ts#L73-L92).

## Acceptance

- [x] Project `buyer` from `$customerId`, join on `buyer`, then separately join on a grouped string `_id`. Reject old source keys, a discarded key on one alternative, dotted components and fields from the wrong scope. Check current-row preservation and object alternatives.
- [x] Verify an array filter can inspect a child through an element condition. Direct `matches.displayName` stays invalid until unwind. Default unwind drops the unmatched parent, preservation keeps it with an absent key, and two matches produce two rows. Keep independent totals safe from duplication.
- [x] A wrong returned display name reports `matches.0.displayName`, `matches.0.display_name` and the outer row index. Projecting the array away skips its validation. Compare malformed missing keys with native output, check both consumers, repeated reads and cleanup on failure or early exit.

## Answer

The existing lookup stage resolves its local operand against the row produced by preceding stages, so no additional runtime implementation was needed. Added public inference checks for a projected `buyer` and grouped string `_id`, with independently written expected row types; invalid old, discarded, dotted and foreign-scope paths are rejected. Added editor completion probes for the current row, selected foreign definition, joined child and unwound path.

Replica-set coverage filters joined arrays with `$elemMatch`, compares grouped lookup results with native aggregate output, verifies unmatched and duplicate join behavior under both unwind modes, and checks malformed foreign documents. A wrong `display_name` value reports application path `matches.0.displayName`, stored path `matches.0.display_name` and outer row index 3. A missing `display_name` is present in native `$lookup` output and produces `missingField` at row index 0. `toArray()` and async iteration reject, repeated reads validate again, and projecting `matches` away skips nested validation. README now documents projected and grouped joins.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3 and MongoDB driver 8.0.0:

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed lint, format, source types and consumer types in NodeNext and bundler modes.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — passed 224 tests across 2 files, including installed-package editor completion checks and replica-set behavior.

## Comments

- 2026-12-28: Claimed on `expansion/reshaped`, based on `integration/expansion` at `4032df7`. Merged the latest integration tip `178df14` before final verification.
- 2026-12-28: Resolved after public consumer, editor, native aggregate, malformed-result and unwind coverage passed with the full package checks.
- 2026-12-28: Follow-up after `baf12d4`: lookup output inference now distributes a literal alias union into one-key row alternatives instead of adding every alias at once. Added exact `InferQueryRow` controls for parent lookups and lookup inside facets; the consumer typecheck passed.
- 2026-12-28: Final follow-up verification on `expansion/review`: the exact parent and facet alias-union row controls pass in both consumer module-resolution modes, and the full package test suite passed (226 tests across 2 files).
