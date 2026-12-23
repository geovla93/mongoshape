# 30: Guard nested address changes

**What to build:** Change a nested postal code only when the filter guarantees that the address already has a value. Callers can still set a complete address to create one.

**Blocked by:** 29 (Update payments and other selected fields)

**Status:** resolved

- [x] For both single and multi-document changes, require a condition for every optional or nullable ancestor in every possible filter. Accept literal `$hasValue` true for either kind and `$ne` against null only for nullable ancestors. Accept unconditional sibling conditions and conditions within `$and` outside any `$or`.
- [x] Check inline, saved and function-returned arguments. Reject a presence-only check, a widened boolean, a condition that can disappear inside `$and` and a condition repeated only inside every `$or` branch. Accept a separate unconditional condition outside the OR.
- [x] Reject literal and dynamically empty filters for guarded changes. Diagnose the changed path and identify the missing parent condition. An adequate condition still rejects a numeric postal code. Verify invalid runtime changes issue zero driver calls.
- [x] Missing and null addresses yield zero matches. For a valid address, inspect the command for `shipping_address` and `shipping_address.postal_code`. Compare stored documents before and after to prove that only the postal code changed. Check both paths on mapped validation failures.

## Answer

Guarded nested changes require an unconditional condition for each optional or nullable parent across every possible filter. Type checks cover inline, saved and function-returned arguments, while runtime validation rejects invalid changes before driver calls. Replica-set probes confirmed missing and null addresses do not match, both mapped paths appear in the command, only the postal code changes, and full address creation succeeds.

Frozen install, `pnpm check`, `pnpm build`, all 132 installed-consumer tests and `git diff --check 7bb1b8e..HEAD` passed. Verification used Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3 and MongoDB Server 8.0.40 on an isolated replica set. Independent tarball-level strict TypeScript and runtime probes confirmed that either missing guard is rejected with the exact parent, both mapped paths and no commands, while a nested `$and` with both guards succeeds.
