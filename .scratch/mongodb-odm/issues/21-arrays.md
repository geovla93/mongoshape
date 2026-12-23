# 21: Store arrays of values and documents

**What to build:** Store tags and lists of embedded addresses while preserving the difference between an omitted list, a null list, an empty list and a list containing null.

**Blocked by:** 20 (Reuse addresses and apply insert defaults)

**Status:** resolved

- [x] Check exact insert and full read types for optional and nullable arrays with independently nullable elements. With optional nullable tags and nullable string elements, verify all four states through direct and typed reads. Include a nonempty string list.
- [x] Reject a null list when only elements are nullable and a null element when only the list is nullable. Type-check invalid elements and exercise sparse arrays, explicit undefined and hidden extra keys at runtime. Observe zero defaults and zero driver calls for invalid supplied inputs.
- [x] Round-trip mapped arrays of embedded documents. Preserve order and caller input, apply insert defaults recursively per element and omit undeclared returned fields at every depth. A null element has no child defaults.
- [x] Verify that a malformed returned element fails before exposure. Include the same element index in the application and mapped stored paths, omit raw values and check that nested or element types cannot silently become `any`.

## Answer

At `9a59311`, all four acceptance items passed in the installed consumer. The frozen install, build and `git diff --check main..HEAD` passed. With `CI=true` and an isolated single-node replica set, all 61 tests passed against MongoDB Server 8.0.17. Verified versions were Node 24.18.0, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0, MongoDB Server 8.0.17 and Vitest 5.1.2.

Rerun with `pnpm install --frozen-lockfile` and `pnpm build`, then set `MONGODB_URI` to a fresh temporary single-node replica set URI and run `CI=true MONGODB_URI='<fresh replica set URI>' pnpm test`.
