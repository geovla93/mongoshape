# 22: Stream and rerun order searches

**What to build:** Save a `find` query and consume it as an array or by async iteration. A later execution sees new matches and an application that stops early releases its cursor.

**Blocked by:** 18 (Install MongoShape and find an order by ID)

**Status:** ready-for-agent

- [ ] An unfiltered search and a search with an empty filter and options both work. No matches produce an empty array or zero iterations. Assert exact full read types separately for the array element and the iteration variable. Require an existence check before indexed access.
- [ ] Validate and capture inputs synchronously. Invalid inputs throw before any driver operation. Mutating the supplied filter cannot change the saved query. Building it performs no database work.
- [ ] Insert a matching order through the driver between executions. Verify the new match appears, each consumption opens a fresh cursor and the original explicit session is used in its state at execution. The caller retains the session and client.
- [ ] Observe cursor closure on exhaustion, early exit with unread batches, validation failure and driver failure. Propagate the original driver error unchanged.
- [ ] With a controlled result order, put two valid documents before a malformed third. The array rejects as a whole. Iteration yields exactly two rows before failing. Both failures identify `find`, result phase, `rowIndex` 2, the same paths, reason, expected type and actual kind or absence without exposing values.
