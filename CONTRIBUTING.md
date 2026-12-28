# Contributing to MongoShape

For application setup and usage, see the [MongoShape guides](README.md#guides). The commands here run from the root of a repository checkout.

## Build and test the package

Use the pnpm version pinned in `package.json` and run `pnpm install --frozen-lockfile` in the checkout. Use `pnpm typecheck` to check the source without emitting files. `pnpm build` runs that check and bundles the ESM entry point and declarations with tsdown. MongoDB stays external so the application supplies the driver.

Run `pnpm check` for Oxlint, Oxfmt, TypeScript, and documentation checks. Lint warnings fail the check. Run `pnpm lint:fix` and `pnpm format` to apply automatic fixes.

| Command | What it checks | Requires MongoDB |
| --- | --- | --- |
| `pnpm typecheck:test` | Strict checking of Vitest suites, helpers and release scripts | No |
| `pnpm typecheck:consumer` | Consumer examples and type assertions against source under NodeNext and bundler resolution | No |
| `pnpm check:docs` | TypeScript examples in the README and local links in the README, guides, and contributor instructions | No |
| `pnpm test:unit` | Public API behavior against source, using driver doubles where needed | No |
| `pnpm test:watch` | Unit tests in watch mode | No |
| `pnpm test:integration` | Reads, writes and aggregation against MongoDB through the installed package | Yes |
| `pnpm test:package` | Installation, existing shop, compiled examples and editor diagnostics and completions | Yes |
| `pnpm test` | All three Vitest projects | Yes |

Group new tests by public feature. Put compile-time assertions in `test/consumer/*.types.ts`. The editor fixture intentionally contains errors and is checked through the installed compiler's language service.

Use an isolated MongoDB replica set for database tests. Pass a test file path to focus on one feature.

```sh
export MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0'
pnpm test:integration test/integration/aggregate/lookup.test.ts
pnpm test
```

On pull requests and pushes to `main`, GitHub Actions runs static checks, unit tests and the two database-backed suites in three independent jobs using Node 24 and MongoDB 8.0.

Vitest builds one tarball and installs the same file in a fresh application and a driver-only shop to verify the bundled declarations, peer-driver identity and runtime behavior. The fresh application and shop compile the strict consumer fixtures and run the paid-order report and BSON round trips with their own driver. The shop runs the same direct driver checks before and after installation, then the suite exercises typed lookups and reports against an isolated database. The suite removes its temporary databases and application after each run.

## Update the documentation

Include the relevant [guides](README.md#guides) and examples in the same pull request as an API change. Use the terms in the [glossary](GLOSSARY.md). The query, write, and aggregation examples share the [shop schema](docs/guides/collections.md).

Keep the README example self-contained in a `ts` code fence. CI compiles it directly from the Markdown using the consumer TypeScript settings. Use relative inline links and plain-text headings for local navigation. The check covers files and heading fragments. Verify longer guide examples against the consumer and integration tests when changing them.

## Release matrix

`pnpm test:release --all` builds one tarball, records its SHA-256, installs those bytes in both applications for every row, and writes a JSON ledger to `.scratch/mongodb-odm/release-37-results.json`. The command exits nonzero when a row is missing or fails. Keep the results file with the release review and retain the tarball for reruns.

The type rows use Node 26.15.1, TypeScript 5.9.3, 6.0.3, 7.0.2 and 7.1.2, NodeNext and bundler resolution, and drivers 7.10.1 and 8.0.0. Each row compiles all consumer fixtures with the strict options in `test/consumer/tsconfig.json` and runs the paid-order and BSON round-trip example in both applications. The runtime rows use Node 22.24.0, 24.24.0 and 26.15.1, both drivers, and MongoDB Server 8.0.40, 8.3.18 and 9.0.9. Two minimum rows use Node 22.24.0, TypeScript 5.9.2, MongoDB Server 8.0.0 and drivers 7.6.0 and 8.0.0.

Point each Node variable at an executable with the exact listed version. Point each server variable at a running replica set of the exact listed version. The runner probes both before a row starts.

```sh
export MONGOSHAPE_NODE_22_BIN=/path/to/node-22
export MONGOSHAPE_NODE_24_BIN=/path/to/node-24
export MONGOSHAPE_NODE_26_BIN=/path/to/node-26
export MONGOSHAPE_MONGO_8_0_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0'
export MONGOSHAPE_MONGO_8_3_URI='mongodb://127.0.0.1:27018/?replicaSet=rs0'
export MONGOSHAPE_MONGO_9_0_URI='mongodb://127.0.0.1:27019/?replicaSet=rs0'
export MONGOSHAPE_MONGO_8_0_MIN_URI='mongodb://127.0.0.1:27020/?replicaSet=rs0'
pnpm test:release --all
```

Run only `--types`, `--runtime` or `--minimum` while preparing the environment. To reuse an already-reviewed tarball, set `MONGOSHAPE_RELEASE_TARBALL` to its path. Set `MONGOSHAPE_RELEASE_RESULTS` to retain each attempt in a separate ledger.
