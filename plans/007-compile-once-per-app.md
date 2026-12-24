# 007 · Compile each installed consumer once per test run

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 007 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat 16ca171..HEAD -- test/installed-app.mjs test/lookup.test.mjs plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Preserve existing work. The field map tests added in plan 005 shifted the installed application tests by 97 lines.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P2 | S | LOW | perf | None | `16ca171` · 2026-12-24 |

## Why this matters

The release matrix starts 16 consumer rows and 20 full rows including the two minimum cases. Each consumer row compiles both installed projects plus one extra shop compile. Each full row compiles each project twice. That schedules 128 full consumer compilations instead of the 72 needed for two distinct installations per row. Removing 56 invocations saves compiler work while keeping independent driver, artifact, module and version checks. This is a count from the call graph. Wall-clock savings have not been measured.

## Current state

`test/release-matrix.mjs:8–16,26–52,186–194` defines the rows. Only the consumer rows use a test name filter. `test/lookup.test.mjs:53–61` always calls `shopApp.runLookup()`, which only compiles. The full suite calls `app.runLookup()` at line 1787. Every row reaches this code at lines 1811–1813.

~~~js
app.runPaidOrders()
shopApp.runPaidOrders()
const editor = await verifyEditor(shopApp.consumerDirectory)
~~~

`test/installed-app.mjs:109–116` compiles the entire application for both commands.

~~~js
runLookup() {
  compileConsumer(cwd)
  runConsumer(cwd, "lookup")
},
runPaidOrders() {
  compileConsumer(cwd)
  runConsumer(cwd, "paid-orders")
},
~~~

The shop repeats this work at lines 168–174. `test/consumer/tsconfig.json:13` includes all top-level TypeScript fixtures in one project. `test/installed-app.mjs:59–69` invokes the local compiler, then runs the emitted entry points under the active Node. `README.md:443–459` distinguishes the source-only consumer check from testing two installed applications with the same package bytes. The local `typecheck:consumer` command emits no JavaScript and is separate from the 128 full compilations counted here.

Keep one consumer object per installation and preserve the existing compiler command, error propagation, environment and Node selection. Follow `test/installed-app.mjs:65,69`.

~~~js
execFileSync(tsc, ["--project", "tsconfig.json"], { cwd, env, stdio: "inherit" })
~~~

~~~js
execFileSync(process.execPath, [`dist/${fileName}.js`], { cwd, stdio: "inherit" })
~~~

The application owns the database and session (`README.md:3`). Preserve the direct driver checks before and after shop adoption. Use ESM, two spaces, double quotes and existing method names.

## Commands you will need

Run from the repository root with Node 26.15.1 or a compatible supported version and pnpm 12.10.1. The repository uses ESM, TypeScript 5.9.3 for local checks and the application's MongoDB driver. For runtime tests set `MONGODB_URI` privately to an isolated, writable replica set. The suite packs the library, installs it in temporary applications and creates and drops test databases. Leave `MONGOSHAPE_RELEASE_TARBALL` unset so it exercises the current checkout.

| Purpose | Command | Expected result |
|---|---|---|
| Prepare a fresh checkout if needed | `pnpm install --frozen-lockfile` | Exit 0, lockfile unchanged |
| Source types | `pnpm typecheck` | No diagnostics |
| Consumer contracts | `pnpm run typecheck:consumer` | Both NodeNext and bundler pass without emitting files |
| Lint and style | `pnpm lint && pnpm format:check` | No warnings or format differences |
| Combined checks | `pnpm check` | Exit 0 |
| Package | `pnpm build` | Exit 0, `dist/index.js` and `dist/index.d.ts` produced |
| Installed package tests | `pnpm test` | Exit 0, all tests pass |

## Scope

**Allowed edits** `test/installed-app.mjs`, `test/lookup.test.mjs` and the assigned status row in `plans/README.md`.

**Keep unchanged** Release matrix definitions and row selection, exact test names, editor probes, application manifests, TS configuration, MongoDB fixtures, generated tarball and library code. Do not share emitted files across applications or test processes. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/007-compile-once-per-app`. Keep a single logical change. If asked to commit, use an imperative subject such as “Compile each installed consumer once per test run”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Count actual compiler invocations

Temporarily put `console.info("[fixture-compile]", cwd.endsWith("existing-shop") ? "shop" : "app")` inside `compileConsumer` in `test/installed-app.mjs`. Keep it until step 3. Count only those markers. The matrix selects exactly the paid-order test by name. Its setup also runs even when an individual case is selected.

**Verify** Run `pnpm exec vitest run test/lookup.test.mjs -t 'runs the compiled paid-order example in both installed applications'` and expect one app marker and two shop markers. Run `pnpm test` and expect two of each. Both commands must pass before changing orchestration.

### 2. Scope successful compilation to each installation

Create a private factory in `test/installed-app.mjs` that closes over one `cwd` and a local `compiled` boolean. Return a synchronous function that calls `compileConsumer(cwd)` on first use and sets the boolean only after successful return. Do not cache failures. Allocate a separate closure inside each of `installConsumer` and `installExistingShop` after its final installation succeeded. Replace the two direct compiler calls per returned object with the corresponding closure. Keep each `runConsumer` invocation unconditional. Retain the shop’s early compile in `beforeAll` and all cleanup paths.

Keep the temporary diagnostic source probes in `test/lookup.test.mjs:151–163,220–232,238–277` independent. They use their own compiler programs and remove their temporary files. Do not cache those programs.

**Verify** Rerun the same paid-order-only command and `pnpm test`. Each must now print exactly one app marker and one shop marker and exit 0. Check `pnpm exec vitest run test/lookup.test.mjs -t 'compiles the strict TypeScript fixtures'` as a separate run. It must compile a fresh app and run its lookup.

### 3. Retain a regression check and remove tracing

Add a per-consumer count of successful full-project compilations to the same closure, observable through a test-only getter or callback. Increment immediately after `compileConsumer` succeeds. Ensure the returned consumer objects expose the live count without spreading an evaluated getter. In the existing paid-order test, assert both counts equal one after both paid-order calls. Keep the paid-order test title and editor verification unchanged. Remove the temporary `console.info`.

**Verify** `rg -F '[fixture-compile]' test/installed-app.mjs` must find nothing. `pnpm exec vitest run test/lookup.test.mjs -t 'runs the compiled paid-order example in both installed applications'` and `pnpm test` both pass the count assertions. `node --check test/installed-app.mjs` exits 0.

## Test plan

Exercise the filtered paid-order case, a lookup-only run and the full suite in separate processes. Check both installations independently. Do not add a timed assertion. If the release environment described in `README.md:459–474` is already available, set `MONGOSHAPE_RELEASE_RESULTS` to a fresh temporary path outside the worktree and run `node test/release-matrix.mjs --all`. Expect 36 checked rows and zero failures. A full matrix is a release check. Document if only the local tests ran.

## Done criteria

- [ ] The paid-order-only run and the full suite both assert exactly one successful compilation per installed application.
- [ ] `rg -F 'runs the compiled paid-order example in both installed applications' test/lookup.test.mjs test/release-matrix.mjs` finds the unchanged title and its filter.
- [ ] `git diff --exit-code -- test/consumer test/release-matrix.mjs test/release-editor.mjs` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 007 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a consumer intentionally edits a top-level fixture between the lookup and paid-order calls, if a filtered run skips an example or compilation, or if the compiler versions or installed driver paths differ from the current checks. Never reuse files across distinct installations to satisfy the count.

## Maintenance notes

This optimization depends on each installed project remaining unchanged between full compiles. If a future test rewrites those fixtures, give it a separate project or explicitly invalidate only that consumer’s success state. Keep editor probes and the two separate database scenarios independent.
