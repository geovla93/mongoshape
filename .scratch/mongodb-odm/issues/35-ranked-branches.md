# 35: Rank customers on independent branches

**What to build:** Build ranked and qualifying pipeline branches from the same saved customer totals. Consume the branches in either order without changing their source, results or session.

**Blocked by:** 34 (Project and rename pipeline fields)

**Status:** resolved

- [x] Support repeatable `sort`, `skip` and `limit` on current rows. Sorting accepts 1–32 distinct current scalar paths, ordered as supplied, with directions 1 or −1. Skip needs a nonnegative safe integer and limit a positive safe integer. Paging can run without a sort and adds no implicit tie-breaker.
- [x] Rank totals by descending total and then by key, limit to ten, rename the key and drop `_id`. Return c1 with 110 followed by c2 with 65. Skipping one between ranking and limiting leaves only c2. A later sort on the renamed key uses literal `customerId` in the command.
- [x] Assert exact array and iteration types. Offer only surviving fields. Reject sorting on a removed `_id` or on `total` when any projection alternative omits it. Check mapped nested sorts, invalid widths and directions, unsafe paging values and synchronous runtime rejections before driver calls.
- [x] Consume qualifying, ranked and source pipelines in that order and in reverse, swapping array and async consumption. The threshold returns c1 alone and the source retains both original groups. Mutating saved stage arguments cannot change any captured branch.
- [x] Observe all six stages including repetitions on a real replica set. Each execution uses a fresh cursor and the original explicit session. Verify closure on exhaustion, early exit with unread batches, validation failure and driver failure.

## Answer

Repeatable sorting and paging work on current pipeline rows, with exact mapped result types and runtime validation before driver calls. Sorting preserves the supplied key order, enforces the 1–32 distinct scalar path limit and uses stored field names for mapped paths. Paging accepts valid safe integers, works without sorting and adds no implicit tie-breaker. The ranked branch returns c1 with 110 followed by c2 with 65, while skipping one before limiting leaves c2. After renaming the key, a later sort sends the literal `customerId` path. Type checks reject removed or conditionally absent fields. Ranked, qualifying and source branches remain independent when consumed in either order, and saved stage argument mutation does not change captured branches. Each execution uses a fresh cursor and the original explicit session. Early exit after reading one of 150 groups closed the real cursor with `killCursors` while batches remained unread.

Frozen install, `pnpm check`, `pnpm build`, and `CI=true pnpm test` against the installed package tarball passed with 169 of 169 tests. `git diff --check main..HEAD` passed. Verification used a disposable MongoDB Server 8.0.40 replica set, Node 24.21.0 and pinned pnpm 12.10.1 through a temporary launcher. The tarball prepack rebuilt the package.
