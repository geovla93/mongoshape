# Export InferQueryRow for finds and pipelines

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Add the root type export in [index.ts](../../../src/index.ts#L19-L22) and public consumer examples. Keep the existing independent [summary assertions](../../../test/consumer/arguments.ts#L121-L149).

## Acceptance

- [x] A full paid find keeps both status literals. Test ID exclusion, amount exclusion, selected nested postal code under an optional nullable parent, and a runtime choice of two projections. Discarded fields fail and alternatives require narrowing.
- [x] Check the report factory, original and renamed branches, regrouping with a literal null key, nullable copied address and a choice of number or Decimal128 sum. A union of two queries yields both row types. Check row, nested leaf and accumulator for accidental `any`.
- [x] Reject definitions, arrays, promises from findOne or toArray, either consumer alone and a mixed query/promise union at type use. Accept a structural equivalent. Compare with independent expected types, iterator variables and `Awaited<ReturnType<typeof query.toArray>>[number]`.
- [x] Verify the type import in both installed consumer modes. No driver interaction is needed to infer a type. Document both examples and the structural boundary.

## Answer

Exported the type-only root alias `InferQueryRow<Q>` with a structural constraint requiring both async iteration and a zero-argument `toArray()` returning a promised array. Its conditional extraction follows the async iterator element, and distributes across unions that satisfy the full surface. No runtime helper or class was added.

The public consumer fixture checks full paid reads without filter narrowing, ID and amount exclusions, a nested projected postal code under an optional nullable parent, a runtime projection choice, report factory output, a renamed branch, a regrouped literal-null key, a nullable copied address, number/Decimal128 sum alternatives, and a union of queries. It compares independent expected types with iterator and `toArray()` rows, rejects invalid surfaces at the type alias, and checks inferred rows and nested values for `any`. README documents the find and report examples and the structural boundary.

Verification on 2026-12-28:

- `node_modules/.bin/oxlint --deny-warnings` passed.
- `node_modules/.bin/oxfmt --check` passed.
- `node_modules/.bin/tsc --noEmit` passed.
- `node_modules/.bin/tsc -p tsconfig.consumer.json --noEmit` passed.
- `node_modules/.bin/tsc -p tsconfig.consumer.json --noEmit --module ESNext --moduleResolution bundler` passed.
- The release editor runner passed on TypeScript 5.9.3 with the installed package; the `InferQueryRow` completion contained `_id` and `total`, and excluded `amount` and `status`.
- Pinned pnpm 12.10.1 packed the built package. The extracted tarball consumer fixture compiled under NodeNext and bundler resolution with TypeScript 5.9.3.
- The built ESM module had no runtime `InferQueryRow` export.

This is type-only work, so no database or runtime suite was needed.

## Comments
- 2026-12-28: Resolved after public source, editor, and installed tarball consumer checks passed.
