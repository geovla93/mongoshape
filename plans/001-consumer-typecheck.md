# 001 · Check consumer types without a database

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 001 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- tsconfig.consumer.json package.json README.md plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P1 | S | LOW | tests | None | `b5109ad` · 2026-12-24 |

## Why this matters

The default check compiles the library alone. A consumer can lose a required type error or receive the wrong row shape while that check stays green. The installed-package suite catches many such regressions, but it installs dependencies and seeds MongoDB even for a focused run. Give contributors a fast way to compile the existing fixtures against the current source.

## Current state

`package.json:21–31` defines the package gates. `tsconfig.json:12–15` limits the compiler to `src/**/*.ts` with `rootDir` set to `src`.

~~~json
"check": "pnpm run lint && pnpm run format:check && pnpm run typecheck",
"typecheck": "tsc --noEmit"
~~~

The two lines are separate entries. `test/consumer/tsconfig.json:2–13` uses strict checking, `skipLibCheck: false` and these final settings.

~~~json
    "outDir": "dist"
  },
  "include": ["*.ts"]
~~~

`test/lookup.test.mjs:53–60` packs the package and installs both apps before running tests. `test/installed-app.mjs:59–65` runs `tsc --project tsconfig.json` in the installed app. `README.md:439–451` describes that workflow. The six current fixtures are `arguments.ts`, `existing-shop.ts`, `lookup.ts`, `paid-orders.ts`, `release-types.ts` and `types.ts` under `test/consumer/`. An in-memory compile with the configuration below passed in both modes with no import of the package’s existing `dist/index.d.ts`.

The glossary (`GLOSSARY.md:73–75`) limits a validated read to the operation’s expected shape. The existing fixtures check those shapes. For example, `test/consumer/types.ts:737–739` contains this negative assertion.

~~~ts
declare const widenedIdProjection: { id: 0 | 1; customerId: 1 }
// @ts-expect-error A widened ID flag cannot imply that the ID is present.
void db.shopOrders.find({}, { projection: widenedIdProjection })
~~~

Keep that public import boundary and the current JSON formatting. Use the existing `pnpm run` chaining style.

## Commands you will need

Run from the repository root with Node 26.15.1 or a compatible supported version and pnpm 12.10.1. The repository uses ESM, TypeScript 5.9.3 for local checks and the application's MongoDB driver. For runtime tests set `MONGODB_URI` privately to an isolated, writable replica set. The suite packs the library, installs it in temporary applications and creates and drops test databases. Leave `MONGOSHAPE_RELEASE_TARBALL` unset so it exercises the current checkout.

| Purpose | Command | Expected result |
|---|---|---|
| Prepare a fresh checkout if needed | `pnpm install --frozen-lockfile` | Exit 0, lockfile unchanged |
| Source types | `pnpm typecheck` | No diagnostics |
| Consumer contracts after step 1 | `pnpm run typecheck:consumer` | Both NodeNext and bundler pass without emitting files |
| Lint and style | `pnpm lint && pnpm format:check` | No warnings or format differences |
| Combined checks | `pnpm check` | Exit 0 |
| Package | `pnpm build` | Exit 0, `dist/index.js` and `dist/index.d.ts` produced |
| Installed package tests | `pnpm test` | Exit 0, all tests pass |

## Scope

**Allowed edits** `tsconfig.consumer.json`, `package.json`, `README.md` and the assigned status row in `plans/README.md`.

**Keep unchanged** `tsconfig.json`, `test/consumer/tsconfig.json`, all fixtures, source, release scripts and `tsdown.config.ts`. Keep the existing package build and prepack commands intact. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/001-consumer-typecheck`. Keep a single logical change. If asked to commit, use an imperative subject such as “Check consumer types without a database”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Compile both module modes locally

Create `tsconfig.consumer.json` at the root. Extend `./test/consumer/tsconfig.json` so its relative include still resolves inside the fixture directory. Set `compilerOptions.noEmit` to true and `compilerOptions.paths` to `{ "mongoshape": ["./src/index.ts"] }`. Do not set `baseUrl`, change module defaults, override `include` or inherit the source-only root directory.

Add this script to `package.json`.

~~~json
"typecheck:consumer": "tsc -p tsconfig.consumer.json && tsc -p tsconfig.consumer.json --module ESNext --moduleResolution bundler"
~~~

This new configuration must stay outside the copied consumer folder. A local path mapping there would defeat the tarball checks.

**Verify** Run `pnpm run typecheck:consumer` with no MongoDB configuration required. Expect exit 0 and no emitted files. Run `pnpm exec tsc -p tsconfig.consumer.json --listFilesOnly | grep -E '/(test/consumer/[^/]+\.ts|src/index\.ts|dist/index\.d\.ts)$'`. Expect all six fixtures and the repository’s `src/index.ts`. No repository `dist/index.d.ts` should appear. Ignore similarly named paths inside dependencies.

### 2. Make consumer regressions fail the normal check

Append `&& pnpm run typecheck:consumer` to the existing `check` command, keeping lint, format checking and source typechecking. Keep `typecheck` source-only so packing a consumer does not recursively test itself.

For a negative control, set `compilerOptions.types` in the new config to `["missing-mongoshape-control"]`, keep the JSON formatted so the format check passes, run the failure check and immediately remove that temporary override.

**Verify** With the temporary types override, `pnpm check` must exit nonzero and report TS2688 for `missing-mongoshape-control`. After removing it, `pnpm check` must exit 0 and show both consumer compiler invocations.

### 3. Document the boundary between the two checks

In `README.md` under “Build and test the package”, describe `pnpm run typecheck:consumer`, the two resolution modes and the absence of a build or database requirement after dependency installation. Update the description of `pnpm check`. Keep the installed-package instructions and explain that they verify bundled declarations, peer-driver identity and runtime behavior.

**Verify** `rg -n 'typecheck:consumer' README.md package.json` must find the README, the script and the combined check. `pnpm check && pnpm build && pnpm test` must exit 0 with the replica set configured for the last command.

## Test plan

Use the existing positive and negative consumer fixtures as the suite. Verify file resolution with `--listFilesOnly` in step 1 and repeat with `--module ESNext --moduleResolution bundler`. Both commands must include the same six fixtures. Confirm the failure control propagates through the full check, then restore the clean configuration. The installed applications must still compile their own copies with unmodified imports.

## Done criteria

- [ ] `pnpm run typecheck:consumer` exits 0 without `MONGODB_URI`. Both compiler modes resolve the root source entry.
- [ ] `pnpm check` fails for the temporary control and passes after restoration. `rg 'missing-mongoshape-control' tsconfig.consumer.json` returns no matches.
- [ ] `git diff --exit-code -- tsconfig.json test/consumer test/installed-app.mjs` exits 0 in a clean worktree.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 001 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a fixture needs a live database merely to typecheck, if either mode resolves this package from `dist`, or if an existing negative assertion becomes unused. Diagnose the resolution difference before considering any fixture edits.

## Maintenance notes

New TypeScript files placed directly in `test/consumer/` join both gates automatically. Keep deliberately invalid editor probes under `test/editor/`. When the fixture layout changes, recheck the inherited include paths and compare the files compiled locally and in the installed app.
