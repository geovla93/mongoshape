# 30: Guard nested address changes

**What to build:** Change a nested postal code only when the filter guarantees that the address already has a value. Callers can still set a complete address to create one.

**Blocked by:** 29 (Update payments and other selected fields)

**Status:** ready-for-agent

- [ ] For both single and multi-document changes, require a condition for every optional or nullable ancestor in every possible filter. Accept literal `$hasValue` true for either kind and `$ne` against null only for nullable ancestors. Accept unconditional sibling conditions and conditions within `$and` outside any `$or`.
- [ ] Check inline, saved and function-returned arguments. Reject a presence-only check, a widened boolean, a condition that can disappear inside `$and` and a condition repeated only inside every `$or` branch. Accept a separate unconditional condition outside the OR.
- [ ] Reject literal and dynamically empty filters for guarded changes. Diagnose the changed path and identify the missing parent condition. An adequate condition still rejects a numeric postal code. Verify invalid runtime changes issue zero driver calls.
- [ ] Missing and null addresses yield zero matches. For a valid address, inspect the command for `shipping_address` and `shipping_address.postal_code`. Compare stored documents before and after to prove that only the postal code changed. Check both paths on mapped validation failures.
