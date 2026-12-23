# 31: Delete one or many orders

**What to build:** Delete one matching order or all matching orders and report the acknowledged deleted count. Make the effect of a filter that loses its final condition explicit to callers.

**Blocked by:** 23 (Reuse scalar filters)

**Status:** resolved

- [x] `deleteOne` and `deleteMany` require a filter, accept an optional session and return an exact number. Compare a mapped customer filter with a direct lookup. Verify zero for no matches and exactly one deletion with multiple matches on the single-document method.
- [x] Reject a visibly empty single-delete filter at compile time. Reject both a literal empty filter and one that becomes empty at runtime on `deleteOne` before any driver operation. Check a missing filter and hidden invalid keys separately.
- [x] Start each `deleteMany` case with three open orders. Both a literal empty filter and a dynamically empty one return three and leave no documents. Document that callers targeting one customer must check that its condition is present.
- [x] Observe the original session, effective write concern and mapped command. Reject unsupported options and unacknowledged writes. An unexpected unacknowledged result exposes no count. Preserve the original driver error on failure.

## Answer

Single and multi-delete operations require filters, accept sessions, and return the acknowledged deletion count. Single deletes reject empty filters at compile time or before driver calls at runtime. Multi-deletes treat empty filters as matching all documents, so callers must ensure a customer condition remains present. Replica-set checks confirmed mapped filters and commands, write concern and session forwarding, option and acknowledgement handling, and preservation of driver errors.

Frozen install, `pnpm check`, `pnpm build`, all 149 installed-consumer tests and `git diff --check main..HEAD` passed. Verification used Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3, Vitest 5.1.2 and MongoDB driver 8.0.0 against an isolated MongoDB Server 8.0.40 replica set.
