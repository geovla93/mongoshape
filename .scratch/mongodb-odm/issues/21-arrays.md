# 21: Store arrays of values and documents

**What to build:** Store tags and lists of embedded addresses while preserving the difference between an omitted list, a null list, an empty list and a list containing null.

**Blocked by:** 20 (Reuse addresses and apply insert defaults)

**Status:** ready-for-agent

- [ ] Check exact insert and full read types for optional and nullable arrays with independently nullable elements. With optional nullable tags and nullable string elements, verify all four states through direct and typed reads. Include a nonempty string list.
- [ ] Reject a null list when only elements are nullable and a null element when only the list is nullable. Type-check invalid elements and exercise sparse arrays, explicit undefined and hidden extra keys at runtime. Observe zero defaults and zero driver calls for invalid supplied inputs.
- [ ] Round-trip mapped arrays of embedded documents. Preserve order and caller input, apply insert defaults recursively per element and omit undeclared returned fields at every depth. A null element has no child defaults.
- [ ] Verify that a malformed returned element fails before exposure. Include the same element index in the application and mapped stored paths, omit raw values and check that nested or element types cannot silently become `any`.
