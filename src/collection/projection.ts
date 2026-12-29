import { Field, type DocumentOf, type FieldShape, type RootKey } from "../field-model.js"
import type { KeysOfUnion } from "./constraints.js"
import { joinPath, fieldEntries, resolveFieldPath } from "./field-path.js"
import { actualKind, inputError, plainRecord } from "./validation.js"

type ProjectionPath<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]:
    | `${Prefix}${K}`
    | (S[K] extends {
        readonly kind: "object"
        readonly children?: infer C
      }
        ? C extends FieldShape
          ? ProjectionPath<C, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]

export type Projection<S extends FieldShape> = Partial<Record<ProjectionPath<S>, 0 | 1>>
type ProjectionSimplify<T> = { [K in keyof T]: T[K] } & {}
type ProjectionOverlapKeys<P> = {
  [K in keyof P & string]:
    | Extract<Exclude<keyof P & string, K>, `${K}.${string}`>
    | {
        [Other in Exclude<keyof P & string, K>]: K extends `${Other}.${string}` ? Other : never
      }[Exclude<keyof P & string, K>]
}[keyof P & string]
type ProjectionHasMixedModes<S extends FieldShape, P> = 1 extends P[Exclude<
  keyof P,
  ProjectionIdKey<S>
>]
  ? 0 extends P[Exclude<keyof P, ProjectionIdKey<S>>]
    ? true
    : false
  : false
type ProjectionArgument<S extends FieldShape, P> = Record<
  Exclude<KeysOfUnion<P>, ProjectionPath<S>>,
  never
> &
  (P extends unknown ? ProjectionArgumentBranch<S, P> : never)
type ProjectionArgumentBranch<S extends FieldShape, P> =
  ProjectionFlagsValid<P> extends true
    ? string extends keyof P
      ? never
      : keyof P extends never
        ? never
        : {} extends P
          ? never
          : ProjectionHasMixedModes<S, P> extends true
            ? never
            : ProjectionOverlapKeys<P> extends never
              ? P
              : never
    : never
type ProjectionFlagsValid<P> = {
  [K in keyof P]-?: {} extends Pick<P, K>
    ? [Exclude<P[K], undefined>] extends [never]
      ? true
      : false
    : [P[K]] extends [0]
      ? true
      : [P[K]] extends [1]
        ? true
        : false
}[keyof P] extends true
  ? true
  : false
type RootProjectionKeys<S extends FieldShape, P> = Extract<keyof S, keyof P>
type ProjectionIdKey<S extends FieldShape> = RootKey<S>
type IsIncluded<P, K extends PropertyKey> = K extends keyof P
  ? P[K] extends 1
    ? true
    : false
  : false
type IsExcluded<P, K extends PropertyKey> = K extends keyof P
  ? P[K] extends 0
    ? true
    : false
  : false
type IncludedRootKeys<S extends FieldShape, P> = {
  [K in RootProjectionKeys<S, P>]: IsIncluded<P, K> extends true ? K : never
}[RootProjectionKeys<S, P>]
type ExcludedRootKeys<S extends FieldShape, P> = {
  [K in RootProjectionKeys<S, P>]: IsExcluded<P, K> extends true ? K : never
}[RootProjectionKeys<S, P>]
type HasIncludedProjection<S extends FieldShape, P, Root extends boolean> = P extends object
  ? 1 extends P[Exclude<keyof P, Root extends true ? ProjectionIdKey<S> : never>]
    ? true
    : 0 extends P[Exclude<keyof P, Root extends true ? ProjectionIdKey<S> : never>]
      ? false
      : Root extends true
        ? ProjectionIdKey<S> extends keyof P
          ? 1 extends P[ProjectionIdKey<S>]
            ? true
            : false
          : false
        : false
  : false
type NestedKeysFor<P, K extends string> = {
  [Path in keyof P & string]: Path extends `${K}.${infer Child}`
    ? IsIncluded<P, Path> extends true
      ? Child
      : never
    : never
}[keyof P & string]
type ProjectionBelow<P, K extends string> = {
  [Path in keyof P & string as Path extends `${K}.${infer Child}` ? Child : never]: P[Path]
}
type NestedIncluded<S extends FieldShape, P> = {
  [K in keyof S & string as NestedKeysFor<P, K> extends never ? never : K]?: S[K] extends {
    readonly kind: "object"
    readonly children?: infer C
  }
    ? C extends FieldShape
      ? ProjectedDocument<C, ProjectionBelow<P, K & string>, false>
      : never
    : never
}
type NestedExcludedKeysFor<P, K extends string> = {
  [Path in keyof P & string]: Path extends `${K}.${infer Child}`
    ? IsExcluded<P, Path> extends true
      ? Child
      : never
    : never
}[keyof P & string]
type OmitNested<Value, Paths> = Value extends null | undefined
  ? Value
  : Value extends object
    ? {
        [K in keyof Value as K extends Paths ? never : K]: K extends keyof Value
          ? Extract<Paths, `${Extract<K, string>}.${string}`> extends infer ChildPaths
            ? [ChildPaths] extends [never]
              ? Value[K]
              : OmitNested<
                  Value[K],
                  ChildPaths extends `${Extract<K, string>}.${infer Child}` ? Child : never
                >
            : Value[K]
          : never
      }
    : Value
type NestedExcluded<S extends FieldShape, P> = {
  [
    K in keyof DocumentOf<S> as NestedExcludedKeysFor<P, K & string> extends never ? never : K
  ]: OmitNested<DocumentOf<S>[K], NestedExcludedKeysFor<P, K & string>>
}
type IncludedProjection<S extends FieldShape, P, Root extends boolean> = ProjectionSimplify<
  Pick<
    DocumentOf<S>,
    Extract<
      | IncludedRootKeys<S, P>
      | (Root extends true
          ? RootKey<S> extends infer Id
            ? Id extends ExcludedRootKeys<S, P>
              ? never
              : Id
            : never
          : never),
      keyof DocumentOf<S>
    >
  > &
    NestedIncluded<S, P>
>
type ExcludedProjection<S extends FieldShape, P> = ProjectionSimplify<
  Omit<DocumentOf<S>, ExcludedRootKeys<S, P> | keyof NestedExcluded<S, P>> & NestedExcluded<S, P>
>
type ProjectedDocument<S extends FieldShape, P, Root extends boolean = true> = [P] extends [never]
  ? DocumentOf<S>
  : P extends unknown
    ? HasIncludedProjection<S, P, Root> extends true
      ? IncludedProjection<S, P, Root>
      : ExcludedProjection<S, P>
    : never

type WithUndeclared<Value> = Value extends (infer Element)[]
  ? WithUndeclared<Element>[]
  : Value extends Record<string, unknown>
    ? { [K in keyof Value]: WithUndeclared<Value[K]> } & Record<string, unknown>
    : Value

type FullReadDocument<S extends FieldShape, IncludeUndeclared extends boolean> = [
  IncludeUndeclared,
] extends [true]
  ? WithUndeclared<DocumentOf<S>>
  : DocumentOf<S>

export type QueryDocument<
  S extends FieldShape,
  Args,
  InheritedIncludeUndeclared extends boolean = false,
> = Args extends [infer Option]
  ? Option extends { readonly includeUndeclared: true }
    ? WithUndeclared<DocumentOf<S>>
    : "projection" extends keyof Option
      ? Option extends { readonly projection: infer P }
        ? ProjectedDocument<S, P>
        : Option extends { readonly projection?: infer P }
          ? [P] extends [never]
            ? DocumentOf<S>
            : never
          : never
      : "includeUndeclared" extends keyof Option
        ? DocumentOf<S>
        : FullReadDocument<S, InheritedIncludeUndeclared>
  : FullReadDocument<S, InheritedIncludeUndeclared>

export type ProjectionOptionConstraint<Option, S extends FieldShape> = Option extends unknown
  ? "projection" extends keyof Option
    ? Option extends { readonly projection: infer P }
      ? { readonly projection: ProjectionArgument<S, P> }
      : Option extends { readonly projection?: infer P }
        ? [P] extends [never]
          ? unknown
          : never
        : never
    : unknown
  : never

const setOwn = <T>(target: Record<string, T>, key: string, value: T): void => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

export function mapProjection(
  fields: FieldShape,
  value: unknown,
  operation: "find" | "findOne" | "aggregate",
): {
  stored: Record<string, 0 | 1>
  selectedFields: FieldShape
} {
  if (!plainRecord(value))
    return inputError(
      "projection",
      "invalidProjection",
      "plain object",
      actualKind(value),
      undefined,
      operation,
    )
  const mapped: Record<string, 0 | 1> = {}
  const application: Record<string, 0 | 1> = {}
  const appPaths: string[] = []
  const idKey = Object.entries(fields).find(
    ([key, field]) => (field.storedName ?? key) === "_id",
  )?.[0]
  let includes = false
  let excludes = false
  let hasSelection = false
  for (const [path, flag] of fieldEntries(value, operation, "projection", undefined, fields)) {
    hasSelection = true
    const resolved = resolveFieldPath(
      fields,
      path,
      operation,
      `projection.${path}`,
      "string",
      "unsupportedProjection",
    )
    if (flag !== 0 && flag !== 1)
      return inputError(
        `projection.${path}`,
        "invalidProjection",
        "0 or 1",
        actualKind(flag),
        resolved.storedPath === path ? undefined : resolved.storedPath,
        operation,
      )
    appPaths.push(path)
    setOwn(application, path, flag as 0 | 1)
    if (path !== idKey) {
      if (flag === 1) includes = true
      else excludes = true
    }
    setOwn(mapped, resolved.storedPath, flag as 0 | 1)
  }
  if (!hasSelection)
    inputError(
      "projection",
      "emptyProjection",
      "non-empty projection",
      "empty object",
      undefined,
      operation,
    )
  if (includes && excludes)
    inputError(
      "projection",
      "mixedProjection",
      "inclusion or exclusion projection",
      "mixed modes",
      undefined,
      operation,
    )
  for (let index = 0; index < appPaths.length; index++) {
    for (let other = index + 1; other < appPaths.length; other++) {
      if (
        appPaths[other]!.startsWith(`${appPaths[index]}.`) ||
        appPaths[index]!.startsWith(`${appPaths[other]}.`)
      )
        inputError(
          `projection.${appPaths[other]}`,
          "overlappingProjection",
          "non-overlapping paths",
          "overlap",
          undefined,
          operation,
        )
    }
  }
  const inclusion = includes || (!excludes && idKey !== undefined && application[idKey] === 1)
  if (!inclusion && idKey && application[idKey] === 1) delete mapped._id
  return {
    stored: mapped,
    selectedFields: projectedFields(fields, application, inclusion),
  }
}

function projectedFields(
  fields: FieldShape,
  projection: Record<string, 0 | 1>,
  includes: boolean,
  appPrefix = "",
): FieldShape {
  const output: Record<string, FieldShape[string]> = {}
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(appPrefix, key)
    const flag = projection[path]
    const nestedSelections = Object.keys(projection).filter((candidate) =>
      candidate.startsWith(`${path}.`),
    )
    if (includes) {
      if (flag === 1 || (appPrefix === "" && (field.storedName ?? key) === "_id" && flag !== 0))
        setOwn(output, key, field)
      else if (nestedSelections.length > 0 && field.kind === "object" && field.children) {
        const children = projectedFields(field.children, projection, true, path)
        setOwn(
          output,
          key,
          new Field("object", field.storedName, undefined, children, undefined, true, false),
        )
      }
    } else if (flag !== 0) {
      if (nestedSelections.length > 0 && field.kind === "object" && field.children) {
        const children = projectedFields(field.children, projection, false, path)
        setOwn(
          output,
          key,
          new Field(
            "object",
            field.storedName,
            undefined,
            children,
            undefined,
            field.isOptional,
            field.isNullable,
          ),
        )
      } else setOwn(output, key, field)
    }
  }
  return output
}
