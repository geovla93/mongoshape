import type { FieldShape } from "../field-model.js"
import { joinPath, resolveFieldPath } from "./field-path.js"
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
type UpdateConflicts<U> =
  | UpdatePathConflict<
      UpdatePathsOf<U, "$set">,
      UpdatePathsOf<U, "$unset"> | UpdatePathsOf<U, "$inc">
    >
  | UpdatePathConflict<UpdatePathsOf<U, "$unset">, UpdatePathsOf<U, "$inc">>
  | UpdatePathConflict<
      UpdatePathsOf<U, "$push">,
      | UpdatePathsOf<U, "$set">
      | UpdatePathsOf<U, "$unset">
      | UpdatePathsOf<U, "$inc">
      | UpdatePathsOf<U, "$addToSet">
    >
  | UpdatePathConflict<
      UpdatePathsOf<U, "$set"> | UpdatePathsOf<U, "$unset"> | UpdatePathsOf<U, "$inc">,
      UpdatePathsOf<U, "$push"> | UpdatePathsOf<U, "$addToSet">
    >
  | UpdatePathConflict<
      UpdatePathsOf<U, "$addToSet">,
      | UpdatePathsOf<U, "$set">
      | UpdatePathsOf<U, "$unset">
      | UpdatePathsOf<U, "$inc">
      | UpdatePathsOf<U, "$push">
    >
  | UpdatePathConflict<
      | UpdatePathsOf<U, "$set">
      | UpdatePathsOf<U, "$unset">
      | UpdatePathsOf<U, "$inc">
      | UpdatePathsOf<U, "$push">,
      UpdatePathsOf<U, "$addToSet">
    >
  | UpdateMapWithinPathConflict<U, "$addToSet">
  | UpdateMapWithinPathConflict<U, "$push">
  | UpdateMapWithinPathConflict<U, "$set">
  | UpdateMapWithinPathConflict<U, "$unset">
  | UpdateMapWithinPathConflict<U, "$inc">
type InvalidUpdateAlternative<U> = U extends unknown
  ? UpdateConflicts<U> extends never
    ? never
    : true
  : never

export type UpdatePathsValid<U> = [InvalidUpdateAlternative<U>] extends [never] ? unknown : never
type GuardCondition<C, Nullable extends boolean> = C extends { readonly $hasValue: true }
  ? true
  : Nullable extends true
    ? C extends { readonly $ne: null }
      ? true
      : false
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
    ? S[Head] extends { readonly kind: "object"; readonly children?: infer Children }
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
type UpdateGuardPaths<U> =
  | UpdatePathsOf<U, "$set">
  | UpdatePathsOf<U, "$unset">
  | UpdatePathsOf<U, "$inc">
  | UpdatePathsOf<U, "$push">
  | UpdatePathsOf<U, "$addToSet">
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
): Set<string> {
  const guards = new Set<string>()
  const visit = (filter: Record<string, unknown>) => {
    const entries = ownDataSnapshot(filter, operation, "filter", "input")
    for (const [path, condition] of Object.entries(entries)) {
      if (path === "$or") continue
      if (path === "$and") {
        if (Array.isArray(condition))
          for (const branch of condition)
            if (plainRecord(branch)) visit(branch as Record<string, unknown>)
        continue
      }
      if (!plainRecord(condition)) continue
      const operators = ownDataSnapshot(condition, operation, `filter.${path}`, "input")
      // mapFilter validates nullable-only $ne and lowers $hasValue:true to $exists + $ne.
      if (operators.$ne === null) guards.add(path)
    }
  }
  visit(mappedFilter)
  return guards
}

export function hasFilterCondition(
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany" | "deleteOne" | "deleteMany",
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
) {
  const unconditionalGuards = collectUnconditionalParentGuards(mappedFilter, operation)
  const usedPaths: string[] = []
  return (operator: string, path: string) => {
    const resolved = resolveFieldPath(
      fields,
      path,
      operation,
      `update.${operator}.${path}`,
      "string",
      "unsupportedUpdatePath",
    )
    const fieldStoredPath = resolved.storedPath === path ? undefined : resolved.storedPath
    if (resolved.storedPath === "_id")
      inputError(
        path,
        "immutableField",
        "mutable field path",
        "root ID",
        fieldStoredPath,
        operation,
      )
    if (
      usedPaths.some(
        (previous) =>
          previous === path || previous.startsWith(`${path}.`) || path.startsWith(`${previous}.`),
      )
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
    let parentPath = ""
    let storedParentPath = ""
    const pathParts = path.split(".")
    for (const [index, parent] of resolved.parents.entries()) {
      const segment = pathParts[index]!
      parentPath = joinPath(parentPath, segment)
      storedParentPath = joinPath(storedParentPath, parent.storedName ?? segment)
      if ((parent.isOptional || parent.isNullable) && !unconditionalGuards.has(storedParentPath))
        inputError(
          path,
          "unsafeNestedUpdate",
          `unconditional value condition on ${parentPath}`,
          "optional or nullable parent",
          fieldStoredPath,
          operation,
        )
    }

    return resolved
  }
}
