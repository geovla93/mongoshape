# 35: Rank customers on independent branches

**What to build:** Build ranked and qualifying pipeline branches from the same saved customer totals. Consume the branches in either order without changing their source, results or session.

**Blocked by:** 34 (Project and rename pipeline fields)

**Status:** ready-for-agent

- [ ] Support repeatable `sort`, `skip` and `limit` on current rows. Sorting accepts 1–32 distinct current scalar paths, ordered as supplied, with directions 1 or −1. Skip needs a nonnegative safe integer and limit a positive safe integer. Paging can run without a sort and adds no implicit tie-breaker.
- [ ] Rank totals by descending total and then by key, limit to ten, rename the key and drop `_id`. Return c1 with 110 followed by c2 with 65. Skipping one between ranking and limiting leaves only c2. A later sort on the renamed key uses literal `customerId` in the command.
- [ ] Assert exact array and iteration types. Offer only surviving fields. Reject sorting on a removed `_id` or on `total` when any projection alternative omits it. Check mapped nested sorts, invalid widths and directions, unsafe paging values and synchronous runtime rejections before driver calls.
- [ ] Consume qualifying, ranked and source pipelines in that order and in reverse, swapping array and async consumption. The threshold returns c1 alone and the source retains both original groups. Mutating saved stage arguments cannot change any captured branch.
- [ ] Observe all six stages including repetitions on a real replica set. Each execution uses a fresh cursor and the original explicit session. Verify closure on exhaustion, early exit with unread batches, validation failure and driver failure.
