# Which environments must the npm package support?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 02
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

What is the smallest supported combination of Node.js, TypeScript versions and compiler settings, MongoDB driver and server versions, and module formats for the first release?

Consider a fresh strict TypeScript project and an existing application that already has the driver installed. What must work after installation, and which compatibility promises are worth maintaining?

## Depends on

- [Where do the MongoDB driver's types stop?](02-driver-types.md)

## Answer

The first release targets Node.js applications using ESM imports. The application and the ODM share one installation of the official MongoDB driver. Declare the supported Node and driver versions in the ODM's `package.json`.

```json
{
  "engines": { "node": "^22.24.0 || ^24.0.0 || ^26.0.0" },
  "peerDependencies": { "mongodb": "^7.6.0 || ^8.0.0" }
}
```

| Component | Supported versions or settings |
| --- | --- |
| MongoDB Server | 8.0.x, 8.3.x and 9.0.x |
| TypeScript | 5.9.x, 6.0.x, 7.0.x and 7.1.x |
| Module resolution | `module: "NodeNext"` with `moduleResolution: "NodeNext"`, or `module: "ESNext"` with `moduleResolution: "bundler"` |
| Compilation target | ES2022 or newer, with Node types available |

Use the same Node minimum for both drivers. [Driver 8 requires Node 22.24.0](https://github.com/mongodb/node-mongodb-native/releases/tag/v8.0.0) and [MongoDB lists driver 7.6 as fully compatible with Server 9.0](https://www.mongodb.com/docs/drivers/compatibility/?all-languages=nodejs&interface=driver). This lets existing applications stay on driver 7 while keeping a single set of supported Node and server versions.

### What must work after installation

- **Fresh application.** Install the ODM and `mongodb@^8` together. Use TypeScript and matching `@types/node` as development dependencies. Include `"node"` in the compiler's `types` list because [TypeScript 6 defaults to an empty list](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html).
- **Existing application.** With a compatible driver already installed, add only the ODM. Keep the existing driver and use its BSON values, including an `ObjectId` imported from `mongodb`. The ODM must avoid introducing a second driver or requiring a separate BSON install. [Driver 8 rejects BSON objects created by BSON 7](https://github.com/mongodb/node-mongodb-native/releases/tag/v8.0.0#bson-type-objects-from-bson-7-are-rejected).
- **Both applications.** Import the published package from its public entry point and resolve its declarations without enabling `skipLibCheck`. Run the paid-order pipeline on Node. Infer the returned fields through the final filter on `total`, and reject a reference to `status` after grouping as specified in [What must type safety guarantee?](01-type-safety.md). The bundler setting covers TypeScript resolution for Node applications. CommonJS `require()` and other runtimes have no support guarantee.

Document the upgrade path for an incompatible installation. Rely on [package manager diagnostics](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#peerdependencies), which may warn or fail depending on configuration. Overriding a conflict leaves the application outside the supported range. The ODM adds no install script or runtime version check.

### Type guarantees

Require all three compiler settings. Document them as prerequisites. An application missing any of them falls outside the type guarantees without a custom compiler error.

```json
{
  "strict": true,
  "exactOptionalPropertyTypes": true,
  "noUncheckedIndexedAccess": true
}
```

- With [exact optional properties](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html), `shipping?: Address` permits omission and rejects an explicit `shipping: undefined` when `Address` excludes `undefined`.
- With [checked indexed access](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html), a caller reading `rows[0]` from an array of grouped results must account for an empty array. Once the row is known to exist, it has the inferred group fields.

## Comments

**Resolved** — The developer confirmed the shared driver, version ranges, ESM imports, compiler prerequisites and both installation scenarios. These are release requirements. No package installation, compilation or database run was performed.
