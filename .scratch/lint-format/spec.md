# Lint and format MongoShape

Use Oxlint's default correctness rules and fail on warnings. Use Oxfmt with two spaces, double quotes, trailing commas, a 100-character line width and no semicolons. Cover source, tests and package configuration. Exclude generated files, dependencies, lockfiles, Markdown, agent tooling and scratch work.

Provide separate commands to check and fix code and a read-only `pnpm check` that also runs TypeScript. Preserve the package API, build, prepack and test behavior.
