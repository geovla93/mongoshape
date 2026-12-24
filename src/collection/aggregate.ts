import type { ClientSession, Collection as DriverCollection, Document } from "mongodb"
import {
  Field,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type RootKey,
} from "../field-model.js"
import type { Exact, InvalidExactAlternative } from "./constraints.js"
import { bsonReadOptions, validateStoredDocument } from "./document.js"
import { resolveFieldPath, type FieldAtPath, type ScalarFieldPath } from "./field-path.js"
import { mapFilter, type ExactFilter, type Filter } from "./filter.js"
import { mapProjection } from "./projection.js"
import { mapSort } from "./read-options.js"
import { validatedCursorRows } from "./cursor.js"
import {
  actualKind,
  inputError,
  plainRecord,
  ownDataSnapshot,
  validateSessionOptions,
} from "./validation.js"

declare const invalidSortArgument: unique symbol

type ScalarPathEveryBranch<S extends FieldShape> = {
  [P in ScalarFieldPath<S>]: false extends (
    S extends unknown ? (P extends ScalarFieldPath<S> ? true : false) : never
  )
    ? never
    : P
}[ScalarFieldPath<S>]
type Ref<S extends FieldShape> = `$${ScalarPathEveryBranch<S>}`
type SortArgument<S extends FieldShape> = {
  readonly [P in ScalarPathEveryBranch<S>]?: 1 | -1
}
type SortKeys<A> = A extends unknown
  ? A extends object
    ? {
        [K in keyof A]-?: Exclude<A[K], undefined> extends never ? never : K
      }[keyof A]
    : never
  : never
type LastOfUnion<U> =
  UnionToIntersection<U extends unknown ? () => U : never> extends () => infer Last ? Last : never
type AtMostThirtyTwoSortKeys<Keys, Count extends unknown[] = []> = [Keys] extends [never]
  ? true
  : string extends Keys
    ? false
    : Count["length"] extends 32
      ? false
      : AtMostThirtyTwoSortKeys<Exclude<Keys, LastOfUnion<Keys>>, [...Count, unknown]>
type RequiredSortKeys<A> = A extends object
  ? {
      [K in keyof A]-?: {} extends Pick<A, K> ? never : K
    }[keyof A]
  : never
type SortAlternativeValid<S extends FieldShape, A> = A extends object
  ? [RequiredSortKeys<A>] extends [never]
    ? false
    : AtMostThirtyTwoSortKeys<SortKeys<A>> extends false
      ? false
      : true extends InvalidExactAlternative<A, SortArgument<S>>
        ? false
        : true
  : false
type ValidSortArgument<S extends FieldShape, A> = false extends (
  A extends unknown ? SortAlternativeValid<S, A> : never
)
  ? never
  : unknown
type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
type CompareDigit<A extends Digit, B extends Digit> = A extends B
  ? "equal"
  : "0123456789" extends `${string}${A}${string}${B}${string}`
    ? "less"
    : "greater"
type CompareDigits<
  A extends string,
  B extends string,
> = A extends `${infer AH extends Digit}${infer AR}`
  ? B extends `${infer BH extends Digit}${infer BR}`
    ? CompareDigit<AH, BH> extends "equal"
      ? AR extends ""
        ? "equal"
        : CompareDigits<AR, BR>
      : CompareDigit<AH, BH>
    : "greater"
  : B extends ""
    ? "equal"
    : "less"
type CompareLength<S extends string, Count extends unknown[] = []> = S extends ""
  ? Count["length"] extends 16
    ? "equal"
    : "short"
  : Count["length"] extends 16
    ? "long"
    : S extends `${string}${infer Rest}`
      ? CompareLength<Rest, [...Count, unknown]>
      : "short"
type SafePageMagnitude<S extends string> =
  CompareLength<S> extends "short"
    ? true
    : CompareLength<S> extends "equal"
      ? CompareDigits<S, "9007199254740991"> extends "greater"
        ? false
        : true
      : false
type PageCountValid<N extends number, Positive extends boolean = false> = N extends number
  ? number extends N
    ? true
    : `${N}` extends `-${string}`
      ? false
      : `${N}` extends "0"
        ? Positive extends true
          ? false
          : true
        : `${N}` extends `${bigint}`
          ? SafePageMagnitude<`${N}`>
          : false
  : never
type SumPath<S extends FieldShape> = {
  [P in ScalarPathEveryBranch<S>]: FieldAtPath<S, P> extends {
    readonly kind: "number" | "decimal128"
  }
    ? FieldAtPath<S, P> extends { readonly kind: "decimal128" }
      ? DecimalPathAllowed<S, P> extends true
        ? P
        : never
      : P
    : never
}[ScalarPathEveryBranch<S>]
type ParentFields<S extends FieldShape, P extends string> = P extends `${infer H}.${infer T}`
  ? H extends keyof S
    ? S[H] extends { readonly kind: "object"; readonly children?: infer C }
      ? C extends FieldShape
        ? [S[H], ...ParentFields<C, T>]
        : [S[H]]
      : [S[H]]
    : []
  : []
type DecimalPathAllowed<S extends FieldShape, P extends string> =
  FieldAtPath<S, P> extends { readonly isNullable: false; readonly isOptional: false }
    ? ParentFields<S, P> extends infer Parents extends readonly unknown[]
      ? Extract<
          Parents[number],
          { readonly isNullable: true } | { readonly isOptional: true }
        > extends never
        ? true
        : false
      : false
    : false
type HasNullableParent<S extends FieldShape, P extends string> =
  Extract<
    ParentFields<S, P>[number],
    { readonly isOptional: true } | { readonly isNullable: true }
  > extends never
    ? false
    : true
type SumReference<S extends FieldShape> = `$${Extract<SumPath<S>, string>}`
type GroupArgument<S extends FieldShape> = {
  readonly _id: Ref<S> | null
}
type GroupKeyField<S extends FieldShape, A> = A extends { readonly _id: infer Key }
  ? GroupKeyFieldValue<S, Key>
  : never
type GroupKeyFieldValue<S extends FieldShape, Key> = Key extends null
  ? Field<"oneOf", undefined, null, false, true>
  : Key extends `$${infer P}`
    ? P extends ScalarFieldPath<S>
      ? FieldAtPath<S, P> extends Field<
          infer K,
          string | undefined,
          infer V,
          infer O,
          infer N,
          boolean,
          infer C,
          infer E
        >
        ? Field<
            K,
            undefined,
            | V
            | (O extends true ? null : never)
            | (N extends true ? null : never)
            | (HasNullableParent<S, P> extends true ? null : never),
            false,
            O extends true
              ? true
              : N extends true
                ? true
                : HasNullableParent<S, P> extends true
                  ? true
                  : false,
            false,
            C,
            E
          >
        : never
      : never
    : never
type Simplify<T> = { [K in keyof T]: T[K] } & {}
type PipelinePath<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]:
    | `${Prefix}${K}`
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? PipelinePath<C, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]
type PipelinePathEveryBranch<S extends FieldShape> = {
  [P in PipelinePath<S>]: false extends (
    S extends unknown ? (P extends PipelinePath<S> ? true : false) : never
  )
    ? never
    : P
}[PipelinePath<S>]
type PipelineRef<S extends FieldShape> = `$${PipelinePathEveryBranch<S>}`
type HasAmbiguousProjectFlag<V> =
  Extract<V, 0 | 1> extends never ? false : [V] extends [0] ? false : [V] extends [1] ? false : true
type ValidProjectValue<S extends FieldShape, K, V> = V extends 0 | 1
  ? number extends V
    ? never
    : K extends PipelinePathEveryBranch<S>
      ? V
      : never
  : V extends PipelineRef<S>
    ? string extends V
      ? never
      : K extends "_id" | "" | `${string}.${string}` | `$${string}` | `${string}\0${string}`
        ? never
        : V
    : never
type ProjectionArg<S extends FieldShape, A> = A extends object
  ? string extends keyof A
    ? never
    : keyof A extends never
      ? never
      : IsUnion<A> extends true
        ? ProjectionArgBranch<S, A>
        : OptionalProjectKeys<A> extends never
          ? ProjectionArgBranch<S, A>
          : never
  : never
type ProjectionArgBranch<S extends FieldShape, A> =
  ProjectAliasCollisions<S, A> extends never
    ? ProjectOverlapKeys<A> extends never
      ? ProjectHasMixedModes<S, A> extends false
        ? {
            [K in keyof A]: K extends string
              ? HasAmbiguousProjectFlag<A[K]> extends true
                ? never
                : ValidProjectValue<S, K, A[K]>
              : never
          }
        : never
      : never
    : never
type OptionalProjectKeys<A> = {
  [K in keyof A]-?: {} extends Pick<A, K>
    ? Exclude<A[K], undefined> extends never
      ? never
      : K
    : never
}[keyof A]
type ProjectOverlapKeys<A> = {
  [K in keyof A & string]:
    | Extract<Exclude<keyof A & string, K>, `${K}.${string}`>
    | {
        [Other in Exclude<keyof A & string, K>]: K extends `${Other}.${string}` ? Other : never
      }[Exclude<keyof A & string, K>]
}[keyof A & string]
type ProjectHasMixedModes<S extends FieldShape, A> =
  Extract<A[Exclude<keyof A, RootKey<S> | "_id">], 0> extends never
    ? false
    : Extract<A[Exclude<keyof A, RootKey<S> | "_id">], 1 | PipelineRef<S>> extends never
      ? false
      : true
type RootSelected<S extends FieldShape, A> = {
  [K in keyof S & string]: K extends keyof A ? (A[K] extends 1 ? K : never) : never
}[keyof S & string]
type RootExcluded<S extends FieldShape, A> = {
  [K in keyof S & string]: K extends keyof A ? (A[K] extends 0 ? K : never) : never
}[keyof S & string]
type NestedRootSelected<S extends FieldShape, A> = {
  [K in keyof S & string]: Extract<keyof A & string, `${K}.${string}`> extends never ? never : K
}[keyof S & string]
type NestedProjection<A, K extends string> = {
  [P in keyof A as P extends `${K}.${infer Child}` ? Child : never]: A[P]
}
type NestedProjectFields<S extends FieldShape, A, Root extends boolean = true> = {
  [
    K in keyof S & string as Extract<keyof A & string, `${K}.${string}`> extends never ? never : K
  ]: S[K] extends Field<
    "object",
    infer Stored,
    unknown,
    infer Optional,
    infer Nullable,
    boolean,
    infer Children,
    undefined
  >
    ? Children extends FieldShape
      ? Field<
          "object",
          Stored,
          DocumentOf<PipelineProjectShape<Children, NestedProjection<A, K>, false>>,
          HasInclusion<S, A, Root> extends true ? true : Optional,
          HasInclusion<S, A, Root> extends true ? false : Nullable,
          false,
          PipelineProjectShape<Children, NestedProjection<A, K>, false>
        >
      : never
    : never
}
type RootIdKeys<S extends FieldShape, Root extends boolean> = Root extends true ? RootKey<S> : never
type HasInclusion<S extends FieldShape, A, Root extends boolean = true> = 1 extends A[Exclude<
  keyof A,
  RootIdKeys<S, Root>
>]
  ? true
  : [Extract<A[keyof A], PipelineRef<S>>] extends [never]
    ? [Exclude<keyof A, RootIdKeys<S, Root>>] extends [never]
      ? Root extends true
        ? 1 extends A[Extract<keyof A, RootKey<S> | "_id">]
          ? true
          : false
        : false
      : false
    : true
type AliasKeys<S extends FieldShape, A> = {
  [K in keyof A & string]: K extends "_id" ? never : A[K] extends PipelineRef<S> ? K : never
}[keyof A & string]
type RetainedProjectKeys<S extends FieldShape, A, Root extends boolean = true> =
  HasInclusion<S, A, Root> extends true
    ? | RootSelected<S, A>
      | NestedRootSelected<S, A>
      | (Root extends true
          ? [RootKey<S>] extends [never]
            ? never
            : RootKey<S> extends keyof A
              ? A[RootKey<S>] extends 0
                ? never
                : RootKey<S>
              : RootKey<S>
          : never)
    : Exclude<keyof S, RootExcluded<S, A>>
type RetainedStoredName<S extends FieldShape, A, Root extends boolean = true> = {
  [K in Extract<RetainedProjectKeys<S, A, Root>, keyof S>]: S[K] extends {
    readonly storedName: infer N
  }
    ? N extends string
      ? N
      : K
    : K
}[Extract<RetainedProjectKeys<S, A, Root>, keyof S>]
type ProjectAliasCollisions<S extends FieldShape, A, Root extends boolean = true> = Extract<
  AliasKeys<S, A>,
  RetainedProjectKeys<S, A, Root> | RetainedStoredName<S, A, Root>
>
type AliasField<S extends FieldShape, V> = S extends unknown ? AliasFieldFor<S, V> : never
type AliasFieldFor<S extends FieldShape, V> = V extends `$${infer P}`
  ? P extends PipelinePathEveryBranch<S>
    ? FieldAtPath<S, P> extends {
        readonly kind: infer K
        readonly isOptional: infer Optional
        readonly isNullable: infer Nullable
        readonly children?: infer Children
        readonly element?: infer Element
      }
      ? Field<
          Extract<K, FieldShape[string]["kind"]>,
          undefined,
          PipelineValueOf<FieldAtPath<S, P>>,
          Optional extends true ? true : HasNullableParent<S, P>,
          Nullable extends true ? true : false,
          false,
          Extract<Children, FieldShape | undefined>,
          Extract<Element, FieldShape[string]["element"]>
        >
      : never
    : never
  : never
type PipelineValueOf<F> = F extends { readonly kind: "object"; readonly children?: infer C }
  ? C extends FieldShape
    ? DocumentOf<C>
    : FieldValueOf<F>
  : FieldValueOf<F>
type ProjectedTop<S extends FieldShape, A, Root extends boolean = true> =
  HasInclusion<S, A, Root> extends true
    ? Omit<
        Pick<S, Extract<RetainedProjectKeys<S, A, Root>, keyof S>>,
        keyof NestedProjectFields<S, A, Root>
      >
    : Omit<S, RootExcluded<S, A> | keyof NestedProjectFields<S, A, Root>>
type AmbiguousAliasKeys<S extends FieldShape, Keys extends keyof S> = {
  [K in Keys]: true extends IsUnion<S[K]> ? K : never
}[Keys]
type ExpandAliasFields<S extends FieldShape, Keys extends keyof S> = [Keys] extends [never]
  ? S
  : ExpandAliasField<S, Keys, LastOfUnion<Keys> & Keys>
type ExpandAliasField<
  S extends FieldShape,
  Keys extends keyof S,
  K extends Keys,
  F extends S[K] = S[K],
> = F extends unknown
  ? ExpandAliasFields<{ [P in keyof S]: P extends K ? F : S[P] }, Exclude<Keys, K>>
  : never
type ProjectShapeWithAliases<S extends FieldShape, Keys> = string extends keyof S
  ? S
  : ExpandAliasFields<S, AmbiguousAliasKeys<S, Extract<Keys, keyof S>>>
type PipelineProjectFields<S extends FieldShape, A, Root extends boolean> = Simplify<
  ProjectedTop<S, A, Root> &
    NestedProjectFields<S, A, Root> & { [K in AliasKeys<S, A>]: AliasField<S, A[K]> }
>
type PipelineProjectShape<S extends FieldShape, A, Root extends boolean = true> = A extends unknown
  ? S extends unknown
    ? Root extends true
      ? ProjectShapeWithAliases<PipelineProjectFields<S, A, Root>, AliasKeys<S, A>>
      : PipelineProjectFields<S, A, Root>
    : never
  : never
type SumField<S extends FieldShape, P extends string> = P extends unknown
  ? FieldAtPath<S, P> extends { readonly kind: "decimal128" }
    ? Field<"decimal128", undefined>
    : Field<"number", undefined>
  : never
type AccumulatorField<S extends FieldShape, E> = E extends { readonly $count: Record<never, never> }
  ? Field<"number", undefined>
  : E extends { readonly $sum: `$${infer P}` }
    ? SumField<S, P>
    : never
type GroupAccumulatorKeys<A> = {
  [K in Exclude<keyof A, "_id">]: Exclude<A[K], undefined> extends never
    ? {} extends Pick<A, K>
      ? never
      : K
    : K
}[Exclude<keyof A, "_id">]
type ValidGroupAlias<K> = K extends string
  ? K extends "" | `$${string}` | `${string}.${string}` | `${string}\0${string}`
    ? false
    : true
  : false
type GroupAccumulatorArgument<S extends FieldShape, A> = {
  [K in GroupAccumulatorKeys<A>]: ValidGroupAlias<K> extends true
    ? ValidAccumulator<S, Exclude<A[K & keyof A], undefined>>
    : never
}
type GroupShape<S extends FieldShape, A> = S extends unknown
  ? A extends GroupArgument<S>
    ? ProjectShapeWithAliases<
        Simplify<
          { _id: GroupKeyField<S, A> } & {
            [K in GroupAccumulatorKeys<A>]: AccumulatorField<S, Exclude<A[K], undefined>>
          }
        >,
        GroupAccumulatorKeys<A>
      >
    : never
  : never
type ValidAccumulator<S extends FieldShape, E> = E extends { readonly $sum: infer P }
  ? P extends SumReference<S>
    ? Exact<E, { readonly $sum: P }>
    : never
  : E extends { readonly $count: infer C }
    ? C extends object
      ? keyof C extends never
        ? Exact<E, { readonly $count: Record<never, never> }>
        : never
      : never
    : never

type AggregateRow<S extends FieldShape> = S extends unknown ? DocumentOf<S> : never

export interface AggregateQuery<S extends FieldShape> extends AsyncIterable<AggregateRow<S>> {
  toArray(): Promise<AggregateRow<S>[]>
  match<const F>(
    filter: F &
      Filter<S> &
      AllBranchFilter<S> &
      NoInfer<ExactFilter<F, Filter<S>>> &
      NoInfer<FilterPathsEveryBranch<S, F>>,
  ): AggregateQuery<S>
  group<const A>(
    specification: A & NoInfer<GroupArgumentValid<S, A>> & NoInfer<GroupEveryBranch<S, A>>,
  ): AggregateQuery<GroupShape<S, A>>
  sort<const A extends SortArgument<S>>(
    specification: A &
      SortArgument<S> &
      NoInfer<
        ValidSortArgument<S, A> extends never ? { readonly [invalidSortArgument]: never } : unknown
      >,
  ): AggregateQuery<S>
  skip<const N extends number>(
    count: N & (PageCountValid<N> extends true ? unknown : never),
  ): AggregateQuery<S>
  limit<const N extends number>(
    count: N & (PageCountValid<N, true> extends true ? unknown : never),
  ): AggregateQuery<S>
  project<const A>(
    specification: A & NoInfer<ProjectionArg<S, A>>,
  ): AggregateQuery<PipelineProjectShape<S, A>>
}
type GroupArgumentValid<S extends FieldShape, A> =
  A extends GroupArgument<S> ? (A extends unknown ? GroupAccumulatorArgument<S, A> : never) : never
type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never
type IsUnion<T, C = T> = T extends C ? ([C] extends [T] ? false : true) : never
type AllBranchFilter<S extends FieldShape> =
  IsUnion<S> extends true ? UnionToIntersection<S extends unknown ? Filter<S> : never> : Filter<S>
type DirectFilterKeys<F> = Exclude<Extract<keyof F, string>, "$and" | "$or">
type LogicalFilterPaths<F> =
  | (F extends { readonly $and?: infer Branches }
      ? NonNullable<Branches> extends readonly (infer Branch)[]
        ? FilterPaths<Branch>
        : never
      : never)
  | (F extends { readonly $or?: infer Branches }
      ? NonNullable<Branches> extends readonly (infer Branch)[]
        ? FilterPaths<Branch>
        : never
      : never)
type FilterPaths<F> = F extends object ? DirectFilterKeys<F> | LogicalFilterPaths<F> : never
type FilterPathsEveryBranch<S extends FieldShape, F> =
  IsUnion<S> extends true
    ? Exclude<FilterPaths<F>, PipelinePathEveryBranch<S>> extends never
      ? unknown
      : never
    : unknown
type GroupBranchValid<S extends FieldShape, A> =
  GroupArgumentValid<S, A> extends never ? false : true
type GroupEveryBranch<S extends FieldShape, A> = false extends (
  A extends unknown
    ? false extends (S extends unknown ? GroupBranchValid<S, A> : never)
      ? false
      : true
    : never
)
  ? never
  : unknown

type DriverAggregate = Pick<DriverCollection, "aggregate">
type Stage = Record<string, unknown>

function defineOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

export function createAggregate<S extends FieldShape>(
  initial: S,
  native: DriverAggregate,
  options?: { readonly session?: ClientSession },
): AggregateQuery<S> {
  const session = validateSessionOptions(options, "aggregate")
  const create = (fields: FieldShape, stages: readonly Stage[]): AggregateQuery<FieldShape> => {
    const append = (stage: Stage, nextFields = fields): AggregateQuery<FieldShape> =>
      create(nextFields, [...stages, stage])
    const consume = async function* (): AsyncIterableIterator<DocumentOf<FieldShape>> {
      const cursor = native.aggregate(stages as Document[], {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      yield* validatedCursorRows(cursor, (raw) =>
        validateStoredDocument(fields, raw, "aggregate", "result"),
      )
    }
    return {
      match(filter: Filter<FieldShape>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one filter",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(filter))
          inputError(
            "filter",
            "invalidFilter",
            "plain object",
            actualKind(filter),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(filter, "aggregate", "filter", "input", undefined, fields)
        const mapped = mapFilter(fields, snapshot, "aggregate", true)
        return append({ $match: mapped })
      },
      group(specification: Record<string, unknown>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one group specification",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(specification))
          inputError(
            "group",
            "invalidGroup",
            "plain object",
            actualKind(specification),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(specification, "aggregate", "group", "input")
        if (!Object.hasOwn(snapshot, "_id"))
          inputError(
            "group._id",
            "missingGroupKey",
            "scalar field reference or null",
            "missing",
            undefined,
            "aggregate",
          )
        const key = snapshot._id
        let mappedKey: unknown
        let keyField: FieldShape[string] | undefined
        if (key === null) {
          mappedKey = null
          keyField = new Field("oneOf", undefined, undefined, undefined, undefined, false, true)
        } else if (typeof key === "string" && key.startsWith("$")) {
          const path = key.slice(1)
          const resolved = resolveFieldPath(
            fields,
            path,
            "aggregate",
            `group._id`,
            "string",
            "unsupportedGroupKey",
          )
          if (resolved.field.kind === "object" || resolved.field.kind === "array")
            inputError(
              "group._id",
              "unsupportedGroupKey",
              "scalar field path",
              resolved.field.kind,
              resolved.storedPath,
              "aggregate",
            )
          mappedKey = `$${resolved.storedPath}`
          keyField = new Field(
            resolved.field.kind,
            undefined,
            resolved.field.choices,
            undefined,
            undefined,
            false,
            resolved.field.isNullable ||
              resolved.field.isOptional ||
              resolved.parents.some((parent) => parent.isNullable || parent.isOptional),
          )
        } else {
          inputError(
            "group._id",
            "invalidGroupKey",
            "scalar field reference or null",
            actualKind(key),
            undefined,
            "aggregate",
          )
        }
        const output: Record<string, FieldShape[string]> = {
          _id:
            keyField ??
            inputError(
              "group._id",
              "invalidGroupKey",
              "scalar field reference or null",
              actualKind(key),
              undefined,
              "aggregate",
            ),
        }
        const mapped: Record<string, unknown> = { _id: mappedKey }
        for (const [name, expression] of Object.entries(snapshot)) {
          if (name === "_id") continue
          if (!name || name.includes(".") || name.startsWith("$") || name.includes("\0"))
            inputError(
              `group.${name}`,
              "invalidOutputAlias",
              "valid field name",
              "string",
              name,
              "aggregate",
            )
          const expressionRecord = plainRecord(expression)
            ? expression
            : inputError(
                `group.${name}`,
                "invalidAccumulator",
                "$sum or $count accumulator",
                actualKind(expression),
                undefined,
                "aggregate",
              )
          const accumulator = ownDataSnapshot(expressionRecord, "aggregate", `group.${name}`)
          if (Reflect.ownKeys(accumulator).length !== 1)
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum or $count accumulator",
              actualKind(expression),
              undefined,
              "aggregate",
            )
          if (Object.hasOwn(accumulator, "$count")) {
            const count = accumulator.$count
            if (!plainRecord(count) || Reflect.ownKeys(count).length !== 0)
              inputError(
                `group.${name}.$count`,
                "invalidAccumulator",
                "empty object",
                actualKind(count),
                undefined,
                "aggregate",
              )
            defineOwn(mapped, name, { $count: {} })
            defineOwn(output, name, new Field("number", undefined))
          } else if (Object.hasOwn(accumulator, "$sum")) {
            const reference = accumulator.$sum
            if (typeof reference !== "string" || !reference.startsWith("$"))
              return inputError(
                `group.${name}.$sum`,
                "invalidAccumulator",
                "scalar field reference",
                actualKind(reference),
                undefined,
                "aggregate",
              )
            const resolved = resolveFieldPath(
              fields,
              reference.slice(1),
              "aggregate",
              `group.${name}.$sum`,
              "string",
              "unsupportedSum",
            )
            const decimal = resolved.field.kind === "decimal128"
            if (resolved.field.kind !== "number" && !decimal)
              inputError(
                `group.${name}.$sum`,
                "unsupportedSum",
                "number or required non-nullable Decimal128 field path",
                resolved.field.kind,
                resolved.storedPath,
                "aggregate",
              )
            if (
              decimal &&
              (resolved.field.isNullable ||
                resolved.field.isOptional ||
                resolved.parents.some((parent) => parent.isNullable || parent.isOptional))
            )
              inputError(
                `group.${name}.$sum`,
                "unsupportedSum",
                "required non-nullable Decimal128 field path",
                "nullable or optional Decimal128 path",
                resolved.storedPath,
                "aggregate",
              )
            defineOwn(mapped, name, { $sum: `$${resolved.storedPath}` })
            defineOwn(output, name, new Field(decimal ? "decimal128" : "number", undefined))
          } else
            inputError(
              `group.${name}`,
              "invalidAccumulator",
              "$sum or $count",
              "object",
              undefined,
              "aggregate",
            )
        }
        return append({ $group: mapped }, Object.freeze(output))
      },
      sort(specification: Record<string, unknown>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one sort specification",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(specification))
          inputError(
            "sort",
            "invalidSort",
            "plain object",
            actualKind(specification),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(
          specification,
          "aggregate",
          "sort",
          "input",
          undefined,
          fields,
        )
        return append({ $sort: mapSort(fields, snapshot, "aggregate") })
      },
      skip(count: number) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one skip count",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!Number.isSafeInteger(count) || count < 0)
          inputError(
            "skip",
            "invalidSkip",
            "nonnegative safe integer",
            actualKind(count),
            undefined,
            "aggregate",
          )
        return append({ $skip: count })
      },
      limit(count: number) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one limit count",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!Number.isSafeInteger(count) || count < 1)
          inputError(
            "limit",
            "invalidLimit",
            "positive safe integer",
            actualKind(count),
            undefined,
            "aggregate",
          )
        return append({ $limit: count })
      },
      project(specification: Record<string, unknown>) {
        if (arguments.length > 1)
          inputError(
            "arguments",
            "unsupportedArguments",
            "one projection",
            "extra arguments",
            undefined,
            "aggregate",
          )
        if (!plainRecord(specification))
          inputError(
            "project",
            "invalidProjection",
            "plain object",
            actualKind(specification),
            undefined,
            "aggregate",
          )
        const snapshot = ownDataSnapshot(
          specification,
          "aggregate",
          "project",
          "input",
          undefined,
          fields,
        )
        if (Reflect.ownKeys(snapshot).length === 0)
          inputError(
            "project",
            "emptyProjection",
            "non-empty projection",
            "empty object",
            undefined,
            "aggregate",
          )

        const mapped: Record<string, unknown> = {}
        const selected: Record<string, 0 | 1> = {}
        const aliases: Array<{
          outputName: string
          expression: string
          source: ReturnType<typeof resolveFieldPath>
        }> = []
        const idKey = Object.entries(fields).find(
          ([key, field]) => (field.storedName ?? key) === "_id",
        )?.[0]
        let inclusion = false
        let exclusion = false
        for (const [name, expression] of Object.entries(snapshot)) {
          if (expression === 0 || expression === 1) {
            if (name !== idKey) {
              if (expression === 1) inclusion = true
              else exclusion = true
            }
            defineOwn(selected, name, expression)
            continue
          }
          if (typeof expression !== "string" || !expression.startsWith("$"))
            inputError(
              `project.${name}`,
              "invalidProjection",
              "0, 1 or field reference",
              actualKind(expression),
              undefined,
              "aggregate",
            )
          if (
            !name ||
            name === "_id" ||
            name.includes(".") ||
            name.startsWith("$") ||
            name.includes("\0")
          )
            inputError(
              `project.${name}`,
              "invalidOutputAlias",
              "valid non-reserved field name",
              "string",
              name,
              "aggregate",
            )
          const reference = expression as string
          const resolved = resolveFieldPath(
            fields,
            reference.slice(1),
            "aggregate",
            `project.${name}`,
            "string",
            "unsupportedProjection",
          )
          aliases.push({
            outputName: name,
            expression: `$${resolved.storedPath}`,
            source: resolved,
          })
          inclusion = true
        }
        if (inclusion && exclusion)
          inputError(
            "project",
            "mixedProjection",
            "inclusion or exclusion projection",
            "mixed modes",
            undefined,
            "aggregate",
          )

        if (Object.hasOwn(selected, "_id") && idKey !== "_id") {
          inputError(
            "project._id",
            "unsupportedProjection",
            "application field name for the root ID",
            "stored field name",
            undefined,
            "aggregate",
          )
        }
        const aliasesAreOnlyInclusions =
          aliases.length > 0 && Object.keys(selected).every((name) => name === idKey)
        const effectiveSelection: Record<string, 0 | 1> = {}
        for (const [name, flag] of Object.entries(selected))
          defineOwn(effectiveSelection, name, flag)
        if (aliasesAreOnlyInclusions && idKey) defineOwn(effectiveSelection, idKey, 1)
        const projection =
          Object.keys(effectiveSelection).length > 0
            ? mapProjection(fields, effectiveSelection, "aggregate")
            : { stored: {}, selectedFields: Object.freeze({}) }
        for (const [path, flag] of Object.entries(projection.stored)) defineOwn(mapped, path, flag)
        if (aliasesAreOnlyInclusions && idKey && selected[idKey] === 0) {
          const idStored = fields[idKey]?.storedName ?? idKey
          defineOwn(mapped, idStored, 0)
        }
        const selectedResult = projection.selectedFields
        const output: Record<string, FieldShape[string]> = {}
        for (const [name, field] of Object.entries(selectedResult))
          if (!(aliasesAreOnlyInclusions && name === idKey && selected[idKey] === 0))
            defineOwn(output, name, field)
        for (const { outputName: name, expression, source: resolved } of aliases) {
          const copied = resolved.field
          if (
            Object.hasOwn(output, name) ||
            Object.values(output).some((field) => (field.storedName ?? "") === name)
          )
            inputError(
              `project.${name}`,
              "overlappingProjection",
              "unique output names",
              "collision",
              name,
              "aggregate",
            )
          for (const { outputName: otherName } of aliases)
            if (
              otherName !== name &&
              (otherName.startsWith(`${name}.`) || name.startsWith(`${otherName}.`))
            )
              inputError(
                `project.${name}`,
                "overlappingProjection",
                "non-overlapping output paths",
                "overlap",
                name,
                "aggregate",
              )
          defineOwn(mapped, name, expression)
          const optional =
            copied.isOptional ||
            resolved.parents.some((parent) => parent.isOptional || parent.isNullable)
          defineOwn(
            output,
            name,
            new Field(
              copied.kind,
              undefined,
              copied.choices,
              copied.children,
              copied.element,
              optional,
              copied.isNullable,
            ),
          )
        }
        return append({ $project: mapped }, Object.freeze(output))
      },
      async toArray() {
        const rows: DocumentOf<FieldShape>[] = []
        for await (const row of consume()) rows.push(row)
        return rows
      },
      [Symbol.asyncIterator]: consume,
    } as unknown as AggregateQuery<FieldShape>
  }
  return create(initial, []) as unknown as AggregateQuery<S>
}
