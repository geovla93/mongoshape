# Issue 37 editor review

Status: **manual review recorded** for the corrected frozen candidate; no further editor regression was reported.

## Candidate

- Tarball: `/private/tmp/mongoshape-37-reviewed.tgz`
- SHA-256: `efc904680ba682852df557ca663c40d397684d297bc236978492550749c4f838`
- Automated editor adapter: `test/release-editor.mjs`
- Fixture: `test/editor/editor.ts`

## Previous user review

In the earlier TypeScript 5.9 and 7.1 review, the user said things seemed to work and feel responsive, and that the TypeScript errors seemed fine apart from a confusing missing nested update parent condition. That diagnostic exposed `__mongoshape_nested_update_guard__` and did not clearly identify the missing condition. This release candidate includes the diagnostic update addressing that feedback.

## Automated checks on this candidate

The final installed consumer matrix ran editor checks on TypeScript 5.9.3, 6.0.3, 7.0.2 and 7.1.2. Each row recorded nine expected diagnostics and six completion contexts. The guarded function-returned update on fixture lines 71–74 is accepted; the unguarded inline, saved-filter and returned-filter updates on lines 65, 67 and 69 each produce the intended missing-parent diagnostic. Its precise message is `Update path 'shipping.postalCode' requires an unconditional value condition on 'shipping'`. The TypeScript 7 native adapter includes the full diagnostic message chain, and the final 16 consumer rows were rerun after that check was added. See [release-37-results.json](release-37-results.json).

The stock suite also passed the guard diagnostic assertions on TypeScript 5.9.3.

## Corrected-candidate manual result

The user reviewed the corrected project on TypeScript 5.9 and 7.1, said the editors felt responsive, and asked, “Are these TS errors expected?” I explained that the nine diagnostics are deliberate invalid-call checks and that the guarded update on lines 71–74 must be clean. No further regression was reported. The user did not explicitly endorse the diagnostic wording beyond that exchange; the current diagnostic text states the nested path and required `shipping` condition without the former internal guard marker or a spurious missing-property request.
