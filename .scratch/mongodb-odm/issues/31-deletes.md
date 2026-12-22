# 31: Delete one or many orders

**What to build:** Delete one matching order or all matching orders and report the acknowledged deleted count. Make the effect of a filter that loses its final condition explicit to callers.

**Blocked by:** 23 (Reuse scalar filters)

**Status:** ready-for-agent

- [ ] `deleteOne` and `deleteMany` require a filter, accept an optional session and return an exact number. Compare a mapped customer filter with a direct lookup. Verify zero for no matches and exactly one deletion with multiple matches on the single-document method.
- [ ] Reject a visibly empty single-delete filter at compile time. Reject both a literal empty filter and one that becomes empty at runtime on `deleteOne` before any driver operation. Check a missing filter and hidden invalid keys separately.
- [ ] Start each `deleteMany` case with three open orders. Both a literal empty filter and a dynamically empty one return three and leave no documents. Document that callers targeting one customer must check that its condition is present.
- [ ] Observe the original session, effective write concern and mapped command. Reject unsupported options and unacknowledged writes. An unexpected unacknowledged result exposes no count. Preserve the original driver error on failure.
