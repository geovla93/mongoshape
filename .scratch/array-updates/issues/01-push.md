# Append one scalar with $push

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend [update operands and mapping](../../../src/collection/update.ts) and both the path-conflict and parent-guard type checks in [update guards](../../../src/collection/update-guards.ts). Use the same runtime resolver as existing operators.

## Acceptance

- [x] Push "paid" into ["paid"]. Expect two occurrences, matched 1 and modified 1. Repeat on two paid orders with updateMany, leaving an open control untouched. Verify an unmatched filter, unrelated stored fields and zero default invocations.
- [x] Push to `shipping.labels` with an unconditional guard. Capture `shipping_address.label_list`. Reject absent guards, `$exists` alone, guards solely inside `$or`, replacing the parent and changing the same path via `$set`. Check disjoint and conditional updates.
- [x] Check choices, nullable elements, wrong BSON, invalid targets, empty or modified operands and hidden keys. Reject invalid calls before I/O. Inspect one native update and no pre-read on success.
- [x] Test missing, null and scalar legacy data in isolated cases. Preserve unacknowledged-write protection, original driver errors and counts for both methods.

## Answer

Added `$push` to the typed update argument and runtime mapper. It accepts one scalar matching a required, non-nullable array's scalar element, including `null` for nullable elements. Every push path uses the shared path resolver, so nested parent guards and overlap checks apply. The mapped operand is a direct MongoDB `$push`; there is no pre-read or insert-default evaluation. Added the README usage example.

Evidence:

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm check` — passed lint, format, package typecheck, and both consumer module-resolution checks.
- Integrated checkout: `source /private/tmp/mongoshape-expansion-env.sh && pnpm check && pnpm build && pnpm test` — all passed; Vitest reported 2 files and 215 tests passed.
- The full suite's installed-application test packed and installed the built tarball into fresh and existing consumers, compiled and ran the public examples, then verified TypeScript diagnostics and completions through the installed editor fixture.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm exec vitest run test/lookup.test.mjs -t 'pushes one scalar|rejects invalid push'` — 2 passed against the isolated MongoDB 8.0 replica set.
- Integration coverage checks duplicate append behavior and counts, `updateMany` scope, mapped nested paths, nullable elements, disjoint updates, unmatched filters, guarded-path rejection, malformed legacy targets, invalid operands, hidden keys, no pre-read, and zero default calls.
- The type fixture checks scalar element values, invalid targets and values, guarded paths, overlap, and a valid conditional update union.

`pnpm` reports that it cannot create the worktree-local node_modules directory because this checkout reuses `node_modules` through the requested symlink; it continues into the scripts, which completed successfully. The symlink is untracked and excluded from the commit.

## Comments

- Implemented in `expansion/push`; the request's shared change map remains maintained by the integration owner.
