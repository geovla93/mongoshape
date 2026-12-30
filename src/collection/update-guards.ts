import type { FieldShape } from "../field-model.js"
import { joinPath } from "./field-path.js"
import { inputError, plainRecord, ownDataSnapshot } from "./validation.js"

type UpdatePathsInMap<M> = M extends object ? keyof M & string : never
type UpdatePathsOf<U, K extends PropertyKey> = U extends unknown
  ? K extends keyof U
    ? UpdatePathsInMap<U[K]>
    : never
  : never
type UpdatePathConflict<A extends string, B extends string> = A extends unknown
  ? B extends unknown
    ? A extends B
      ? A
      : A extends `${B}.${string}`
        ? A
        : B extends `${A}.${string}`
          ? B
          : never
    : never
  : never
type UpdateWithinPathConflict<Paths extends string> = {
  [Path in Paths]:
    | Extract<Exclude<Paths, Path>, `${Path}.${string}`>
    | {
        [Other in Exclude<Paths, Path>]: Path extends `${Other}.${string}` ? Other : never
      }[Exclude<Paths, Path>]
}[Paths]
type UpdateWithinPathConflictInMaps<M> = M extends object
  ? UpdateWithinPathConflict<keyof M & string>
  : never
type UpdateMapWithinPathConflict<U, K extends PropertyKey> = U extends unknown
  ? K extends keyof U
    ? UpdateWithinPathConflictInMaps<U[K]>
    : never
  : never
type UpdateOperator =
  | "$set"
  | "$setOnInsert"
  | "$unset"
  | "$inc"
  | "$mul"
  | "$min"
  | "$max"
  | "$currentDate"
  | "$push"
  | "$addToSet"
  | "$pull"
type UpdatePathsExcept<U, Excluded extends UpdateOperator> = {
  [Operator in UpdateOperator]: Operator extends Excluded ? never : UpdatePathsOf<U, Operator>
}[UpdateOperator]
type UpdateOperatorPathConflicts<U> = {
  [Operator in UpdateOperator]: UpdatePathConflict<
    UpdatePathsOf<U, Operator>,
    UpdatePathsExcept<U, Operator>
  >
}[UpdateOperator]
type UpdateOperatorWithinPathConflicts<U> = {
  [Operator in UpdateOperator]: UpdateMapWithinPathConflict<U, Operator>
}[UpdateOperator]
type UpdateConflicts<U> = UpdateOperatorPathConflicts<U> | UpdateOperatorWithinPathConflicts<U>
type InvalidUpdateAlternative<U> = U extends unknown
  ? UpdateConflicts<U> extends never
    ? never
    : true
  : never

export type UpdatePathsValid<U> = [InvalidUpdateAlternative<U>] extends [never] ? unknown : never
type GuardCondition<C, Nullable extends boolean> = C extends { readonly $hasValue: true }
  ? true
  : C extends { readonly $exists: true }
    ? Nullable extends true
      ? false
      : true
    : Nullable extends true
      ? C extends { readonly $ne: null }
        ? true
        : C extends
              | { readonly $elemMatch: unknown }
              | { readonly $contains: unknown }
              | { readonly $in: readonly unknown[] }
              | { readonly $all: readonly unknown[] }
              | { readonly $size: number }
          ? true
          : false
      : C extends
            | { readonly $elemMatch: unknown }
            | { readonly $contains: unknown }
            | { readonly $in: readonly unknown[] }
            | { readonly $all: readonly unknown[] }
            | { readonly $size: number }
        ? true
        : false
type FilterBranchHasGuard<F, Path extends string, Nullable extends boolean> = Path extends keyof F
  ? GuardCondition<F[Path], Nullable>
  : false
type GuardInAnd<
  A extends readonly unknown[],
  Path extends string,
  Nullable extends boolean,
> = A extends readonly [infer Head, ...infer Tail]
  ? FilterHasGuard<Head, Path, Nullable> extends true
    ? true
    : GuardInAnd<Tail, Path, Nullable>
  : false
type GuardInFilterBranch<F, Path extends string, Nullable extends boolean> =
  FilterBranchHasGuard<F, Path, Nullable> extends true
    ? true
    : F extends { readonly $and: infer A extends readonly unknown[] }
      ? GuardInAnd<A, Path, Nullable>
      : false
type FilterHasGuard<F, Path extends string, Nullable extends boolean> = [
  F extends unknown ? GuardInFilterBranch<F, Path, Nullable> : never,
] extends [true]
  ? true
  : false
type MissingUpdateGuard<
  S extends FieldShape,
  Path extends string,
  F,
  FullPath extends string = Path,
  Prefix extends string = "",
> = Path extends `${infer Head}.${infer Tail}`
  ? Head extends keyof S & string
    ? S[Head] extends { readonly kind: "array" }
      ? Tail extends `$${string}.${string}`
        ? (
            S[Head] extends { readonly isOptional: true }
              ? FilterHasGuard<F, `${Prefix}${Head}`, false>
              : S[Head] extends { readonly isNullable: true }
                ? FilterHasGuard<F, `${Prefix}${Head}`, true>
                : true
          ) extends true
          ? never
          : `Update path '${FullPath}' requires an unconditional value condition on '${Prefix}${Head}'`
        : never
      : S[Head] extends { readonly kind: "object"; readonly children?: infer Children }
        ? Children extends FieldShape
          ? (
              S[Head] extends { readonly isOptional: true }
                ? FilterHasGuard<
                    F,
                    `${Prefix}${Head}`,
                    S[Head] extends { readonly isNullable: true } ? true : false
                  >
                : S[Head] extends { readonly isNullable: true }
                  ? FilterHasGuard<F, `${Prefix}${Head}`, true>
                  : true
            ) extends true
            ? MissingUpdateGuard<Children, Tail, F, FullPath, `${Prefix}${Head}.`>
            : `Update path '${FullPath}' requires an unconditional value condition on '${Prefix}${Head}'`
          : never
        : false
    : never
  : never
type UpdateGuardPaths<U> = UpdatePathsOf<U, UpdateOperator>
type UpdateGuardErrors<S extends FieldShape, F, U> = {
  [Path in UpdateGuardPaths<U> & string]: MissingUpdateGuard<S, Path, F>
}[UpdateGuardPaths<U> & string]

export type UpdateGuardsValid<S extends FieldShape, F, U> = [UpdateGuardErrors<S, F, U>] extends [
  never,
]
  ? unknown
  : [Extract<UpdateGuardErrors<S, F, U>, string>] extends [never]
    ? "Invalid nested update condition"
    : Extract<UpdateGuardErrors<S, F, U>, string>

function collectUnconditionalParentGuards(
  mappedFilter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): { value: Set<string>; exists: Set<string> } {
  const guards = { value: new Set<string>(), exists: new Set<string>() }
  const visit = (filter: Record<string, unknown>, prefix = "") => {
    const entries = ownDataSnapshot(filter, operation, "filter", "input")
    for (const [path, condition] of Object.entries(entries)) {
      if (path === "$or") continue
      if (path === "$and") {
        if (Array.isArray(condition))
          for (const branch of condition)
            if (plainRecord(branch)) visit(branch as Record<string, unknown>, prefix)
        continue
      }
      if (!plainRecord(condition)) continue
      const operators = ownDataSnapshot(condition, operation, `filter.${path}`, "input")
      const storedPath = joinPath(prefix, path)
      // mapFilter validates nullable-only $ne and lowers $hasValue:true to $exists + $ne.
      if (
        operators.$ne === null ||
        operators.$elemMatch !== undefined ||
        operators.$contains !== undefined ||
        operators.$all !== undefined ||
        operators.$size !== undefined ||
        (Array.isArray(operators.$in) && operators.$in.length > 0)
      )
        guards.value.add(storedPath)
      if (operators.$exists === true) guards.exists.add(storedPath)
      if (plainRecord(operators.$elemMatch)) visit(operators.$elemMatch, joinPath(storedPath, "$"))
    }
  }
  visit(mappedFilter)
  return guards
}

export function hasFilterCondition(
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany" | "replaceOne" | "deleteOne" | "deleteMany",
): boolean {
  const entries = ownDataSnapshot(filter, operation, "filter", "input")
  const conditions = Object.entries(entries)
  const ordinaryCondition = conditions.some(([key]) => key !== "$and" && key !== "$or")
  const and = entries.$and
  const or = entries.$or
  const andCondition =
    and !== undefined &&
    Array.isArray(and) &&
    and.some((branch) => plainRecord(branch) && hasFilterCondition(branch, operation))
  const orCondition =
    or !== undefined &&
    Array.isArray(or) &&
    or.length > 0 &&
    or.every((branch) => plainRecord(branch) && hasFilterCondition(branch, operation))
  return ordinaryCondition || andCondition || orCondition
}

// All operators in one update share the same set of paths and parent guards.
export function createUpdatePathResolver(
  fields: FieldShape,
  mappedFilter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  arrayFilterBindings: ReadonlySet<string> = new Set(),
  arrayFilterGuards: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
) {
  const unconditionalGuards = collectUnconditionalParentGuards(mappedFilter, operation)
  const usedPaths: string[] = []
  return (operator: string, path: string) => {
    const parts = path.split(".")
    let current = fields
    let arrayElement: FieldShape[string] | undefined
    let storedPath = ""
    const parents: { field: FieldShape[string]; path: string; storedPath: string }[] = []
    let field: FieldShape[string] | undefined
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index]!
      if (part === "$" || part === "$[]" || /^\$\[[a-z][A-Za-z0-9]*\]$/.test(part)) {
        field = arrayElement
        if (!field)
          inputError(
            path,
            "unsupportedUpdatePath",
            "positional segment after an array field",
            "positional segment",
            storedPath,
            operation,
          )
        storedPath = joinPath(storedPath, part)
        arrayElement = undefined
        const identifier = part.match(/^\$\[([a-z][A-Za-z0-9]*)\]$/)?.[1]
        if (identifier && arrayFilterBindings.has(identifier))
          unconditionalGuards.value.add(storedPath)
        if ((field!.isOptional || field!.isNullable) && index < parts.length - 1)
          parents.push({
            field: field!,
            path: parts.slice(0, index + 1).join("."),
            storedPath,
          })
        if (field!.kind === "object" && field!.children) current = field!.children
        else if (index !== parts.length - 1)
          inputError(
            path,
            "unsupportedUpdatePath",
            "scalar array element at end of path",
            "nested path",
            storedPath,
            operation,
          )
        continue
      }
      field = Object.hasOwn(current, part) ? current[part] : undefined
      if (!field)
        inputError(
          `update.${operator}.${path}`,
          "unknownField",
          "declared field path",
          "string",
          undefined,
          operation,
        )
      storedPath = joinPath(storedPath, field!.storedName ?? part)
      if (index < parts.length - 1) {
        const next = parts[index + 1]!
        if (
          field!.kind === "array" &&
          (next === "$" || next === "$[]" || /^\$\[[a-z][A-Za-z0-9]*\]$/.test(next))
        ) {
          arrayElement = field!.element
          parents.push({ field: field!, path: parts.slice(0, index + 1).join("."), storedPath })
        } else if (field!.kind === "object" && field!.children) {
          current = field!.children
          parents.push({ field: field!, path: parts.slice(0, index + 1).join("."), storedPath })
        } else {
          inputError(
            `update.${operator}.${path}`,
            "unsupportedUpdatePath",
            "declared object or positional array path",
            "array or scalar path",
            storedPath,
            operation,
          )
        }
      }
    }
    const resolved = { field: field!, storedPath, parents }
    const fieldStoredPath = resolved.storedPath === path ? undefined : resolved.storedPath
    if (resolved.storedPath === "_id" && operator !== "$setOnInsert")
      inputError(
        path,
        "immutableField",
        "mutable field path",
        "root ID",
        fieldStoredPath,
        operation,
      )
    if (
      usedPaths.some((previous) => {
        const canonical = (value: string) =>
          value.replace(/\.\$(?:\[[a-z][A-Za-z0-9]*\]|\[\])?/g, ".$[]")
        const a = canonical(previous),
          b = canonical(path)
        return a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`)
      })
    )
      inputError(
        path,
        "overlappingPath",
        "non-overlapping update paths",
        "overlap",
        fieldStoredPath,
        operation,
      )
    usedPaths.push(path)
    for (const parent of resolved.parents) {
      const namedParent = parent.path.match(/\.\$\[([a-z][A-Za-z0-9]*)\](?:\.(.*))?$/)
      const namedIdentifier = namedParent?.[1]
      const namedFieldPath = namedParent?.[2] ?? ""
      if (namedIdentifier && arrayFilterGuards.get(namedIdentifier)?.has(namedFieldPath))
        unconditionalGuards.value.add(parent.storedPath)
      if (
        (parent.field.isNullable && !unconditionalGuards.value.has(parent.storedPath)) ||
        (!parent.field.isNullable &&
          parent.field.isOptional &&
          !unconditionalGuards.value.has(parent.storedPath) &&
          !unconditionalGuards.exists.has(parent.storedPath))
      )
        inputError(
          path,
          "unsafeNestedUpdate",
          `unconditional value condition on ${parent.path}`,
          "optional or nullable parent",
          fieldStoredPath,
          operation,
        )
    }

    return resolved
  }
}
