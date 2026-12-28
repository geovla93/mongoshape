# Verify the integrated package from public imports

Status: open
Type: task
Blocked by: 01, 02, 03, 04, infer-query-row/01, facet-joins/01

[Specification](../spec.md) · [Delivery map](../map.md)

Collect evidence from [reads](01-definitions-and-reads.md), [writes](02-writes.md), [pipelines](03-pipeline.md), [combined tests](04-combined-contracts.md), [row inference](../../infer-query-row/issues/01-export-query-row.md) and [facet composition](../../facet-joins/issues/01-preserve-summary.md).

Verify the existing application and all additions as one package using the [release instructions](../../../README.md#release-matrix). Publication is separate.

## Acceptance

- [ ] Check the documented examples from public ESM imports. Include every existing operation family, the new helper and the composed report. Assert agreement with independent expected types and native output in both installed applications.
- [ ] Run the repository checks, build and test suite, then verify one frozen tarball with `node test/release-matrix.mjs --all` in the configured release environment. Record the artifact identity, matrix ledger location, editor review and any failures or missing rows. Keep historical release evidence separate.
- [ ] Review before/after compiler diagnostics on the same schemas, branch counts and compiler version, including queries that never join. Investigate new recursion failures or unexplained growth. Do not relax exactness to make the build pass.
- [ ] Confirm no experimental fixtures, accidental runtime export, new driver copy or unintended public API. Leave publication and release approval to the maintainer.

## Comments
