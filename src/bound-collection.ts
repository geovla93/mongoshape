import {
  Binary,
  ClientSession,
  Decimal128,
  Long,
  ObjectId,
  UUID,
  type Collection as DriverCollection,
  type FindCursor,
} from "mongodb"
import {
  Field,
  matchesField,
  type DocumentOf,
  type FieldShape,
  type FieldValueOf,
  type InsertDocument,
  type RootKey,
} from "./field-model.js"

type ScalarValue<F> = FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
type MembershipValue<F> = Exclude<ScalarValue<F>, null>
type ScalarOperators<F> = {
  readonly $eq?: ScalarValue<F>
  readonly $ne?: ScalarValue<F>
  readonly $isNull?: F extends { readonly isNullable: true } ? true : never
  readonly $in?: readonly MembershipValue<F>[]
  readonly $nin?: readonly MembershipValue<F>[]
  readonly $exists?: boolean
} & (F extends { readonly kind: "number" | "date" | "decimal128" | "string" | "oneOf" }
  ? {
      readonly $lt?: MembershipValue<F>
      readonly $lte?: MembershipValue<F>
      readonly $gt?: MembershipValue<F>
      readonly $gte?: MembershipValue<F>
    }
  : unknown)
type AtLeastOne<T, Keys extends keyof T = keyof T> = Keys extends keyof T
  ? Required<Pick<T, Keys>> & Partial<Omit<T, Keys>>
  : never
type ScalarFilterValue<F> = ScalarValue<F> | (ScalarOperators<F> & AtLeastOne<ScalarOperators<F>>)
type NullableOperators<F> = F extends { readonly isNullable: true }
  ? {
      readonly $isNull?: true
      readonly $eq?: null
      readonly $ne?: null
    }
  : unknown
type ObjectFilterOperators<F> = {
  readonly $exists?: boolean
  readonly $hasValue?: true
} & NullableOperators<F>
type ObjectFilterValue<F> =
  | (ObjectFilterOperators<F> & AtLeastOne<ObjectFilterOperators<F>>)
  | (F extends { readonly isNullable: true } ? null : never)
type ElementValue<E> = E extends { readonly kind: "object" | "array" }
  ? never
  : FieldValueOf<E> | (E extends { readonly isNullable: true } ? null : never)
type ArrayFilterOperators<F> = {
  readonly $exists?: boolean
  readonly $contains?: F extends { readonly element?: infer E } ? ElementValue<E> : never
} & (F extends { readonly isNullable: true } ? { readonly $isNull?: true } : unknown)
type ArrayFilterValue<F> = ArrayFilterOperators<F> & AtLeastOne<ArrayFilterOperators<F>>
type FieldFilterValue<F> = F extends { readonly kind: "object" }
  ? ObjectFilterValue<F>
  : F extends { readonly kind: "array" }
    ? ArrayFilterValue<F>
    : ScalarFilterValue<F>
type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never
type NestedFieldPathFilters<S extends FieldShape, Prefix extends string = ""> = UnionToIntersection<
  {
    [K in keyof S & string]: S[K] extends {
      readonly kind: "object"
      readonly children?: infer C
    }
      ? C extends FieldShape
        ? FieldPathFilters<C, `${Prefix}${K}.`>
        : never
      : never
  }[keyof S & string]
>
type FieldPathFilters<S extends FieldShape, Prefix extends string = ""> = {
  readonly [K in keyof S & string as `${Prefix}${K}`]?: FieldFilterValue<S[K]>
} & NestedFieldPathFilters<S, Prefix>
type Filter<S extends FieldShape> = FieldPathFilters<S> & {
  readonly $and?: readonly [Filter<S>, ...Filter<S>[]]
  readonly $or?: readonly [Filter<S>, ...Filter<S>[]]
}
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
type Projection<S extends FieldShape> = Partial<Record<ProjectionPath<S>, 0 | 1>>
type ScalarFieldPath<S extends FieldShape, Prefix extends string = ""> = {
  [K in keyof S & string]: S[K] extends { readonly kind: "object"; readonly children?: infer C }
    ? C extends FieldShape
      ? ScalarFieldPath<C, `${Prefix}${K}.`>
      : never
    : S[K] extends { readonly kind: "array" }
      ? never
      : `${Prefix}${K}`
}[keyof S & string]
type FieldAtPath<
  S extends FieldShape,
  Path extends string,
> = Path extends `${infer Head}.${infer Tail}`
  ? Head extends keyof S
    ? S[Head] extends { readonly kind: "object"; readonly children?: infer Children }
      ? Children extends FieldShape
        ? FieldAtPath<Children, Tail>
        : never
      : never
    : never
  : Path extends keyof S
    ? S[Path]
    : never
type DistinctValues<S extends FieldShape, Path extends string> = Path extends unknown
  ? ScalarValue<FieldAtPath<S, Path>>[]
  : never
type Sort<S extends FieldShape> = Partial<Record<ScalarFieldPath<S>, 1 | -1>>
type FindOneOptions<S extends FieldShape, P extends Projection<S> = Projection<S>> = {
  readonly session?: ClientSession
  readonly projection?: P
  readonly sort?: Sort<S>
}
type FindOptions<S extends FieldShape, P extends Projection<S> = Projection<S>> = FindOneOptions<
  S,
  P
> & {
  readonly skip?: number
  readonly limit?: number
}
type ProjectionSimplify<T> = { [K in keyof T]: T[K] } & {}
type SessionOptions = { readonly session?: ClientSession }
type UpdateSetPathName<
  S extends FieldShape,
  K extends keyof S & string,
  Prefix extends string,
  Root extends boolean,
> = Root extends true ? (K extends RootKey<S> ? never : `${Prefix}${K}`) : `${Prefix}${K}`
type UpdateSetPath<
  S extends FieldShape,
  Prefix extends string = "",
  Root extends boolean = true,
> = {
  [K in keyof S & string]:
    | UpdateSetPathName<S, K, Prefix, Root>
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? UpdateSetPath<C, `${Prefix}${K}.`, false>
          : never
        : never)
}[keyof S & string]
type UpdateValue<F> = F extends { readonly kind: "object"; readonly children?: infer C }
  ? C extends FieldShape
    ? DocumentOf<C> | (F extends { readonly isNullable: true } ? null : never)
    : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
  : FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
type UpdateDescendantPaths<
  S extends FieldShape,
  Kind extends "unset" | "inc",
  Prefix extends string = "",
> = {
  [K in keyof S & string]:
    | (Kind extends "unset"
        ? S[K] extends { readonly isOptional: true }
          ? `${Prefix}${K}`
          : never
        : S[K] extends {
              readonly kind: "number" | "decimal128"
              readonly isOptional: false
              readonly isNullable: false
            }
          ? `${Prefix}${K}`
          : never)
    | (S[K] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? UpdateDescendantPaths<C, Kind, `${Prefix}${K}.`>
          : never
        : never)
}[keyof S & string]
type UpdatePathsInMap<M> = M extends unknown ? (M extends object ? keyof M & string : never) : never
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
type UpdateWithinPathConflictInMaps<M> = M extends unknown
  ? M extends object
    ? UpdateWithinPathConflict<keyof M & string>
    : never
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
  | UpdateMapWithinPathConflict<U, "$set">
  | UpdateMapWithinPathConflict<U, "$unset">
  | UpdateMapWithinPathConflict<U, "$inc">
type InvalidUpdateAlternative<U> = U extends unknown
  ? UpdateConflicts<U> extends never
    ? never
    : true
  : never
type UpdatePathsValid<U> = [InvalidUpdateAlternative<U>] extends [never] ? unknown : never
type GuardCondition<C, Nullable extends boolean> = C extends unknown
  ? C extends { readonly $hasValue: true }
    ? true
    : Nullable extends true
      ? C extends { readonly $ne: null }
        ? true
        : false
      : false
  : never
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
type UpdateGuardErrors<S extends FieldShape, F, U> = {
  [Path in UpdateGuardPaths<U> & string]: MissingUpdateGuard<S, Path, F>
}[UpdateGuardPaths<U> & string]
type UpdateGuardsValid<S extends FieldShape, F, U> = [UpdateGuardErrors<S, F, U>] extends [never]
  ? unknown
  : { readonly __mongoshape_nested_update_guard__: UpdateGuardErrors<S, F, U> }
type NonEmpty<T> = AtLeastOne<T>
type UpdateArgument<S extends FieldShape> = NonEmpty<{
  readonly $set?: NonEmpty<{
    readonly [P in UpdateSetPath<S>]: UpdateValue<FieldAtPath<S, P>>
  }>
  readonly $unset?: NonEmpty<{ readonly [P in UpdateDescendantPaths<S, "unset">]: 1 }>
  readonly $inc?: NonEmpty<{
    readonly [P in UpdateDescendantPaths<S, "inc">]: FieldValueOf<FieldAtPath<S, P>>
  }>
}>
type UpdateResult = { matchedCount: number; modifiedCount: number }
type OperationOptions<S extends FieldShape, P extends Projection<S> = Projection<S>> = {
  readonly session?: ClientSession
  readonly projection?: P
}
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
type QueryDocument<S extends FieldShape, Args> = Args extends [infer Option]
  ? Option extends unknown
    ? "projection" extends keyof Option
      ? Option extends { readonly projection: infer P }
        ? ProjectedDocument<S, P>
        : Option extends { readonly projection?: infer P }
          ? [P] extends [never]
            ? DocumentOf<S>
            : never
          : never
      : DocumentOf<S>
    : never
  : DocumentOf<S>
type KeysOfUnion<T> = T extends unknown ? keyof T : never
type Exact<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  (NonNullable<T> extends Record<string, unknown>
    ? {
        [K in keyof T & keyof Allowed]?: NonNullable<T[K]> extends readonly (infer Item)[]
          ? NonNullable<Allowed[K]> extends readonly (infer AllowedItem)[]
            ? | (
                  | Exact<Exclude<Item, null | undefined>, Exclude<AllowedItem, null | undefined>>
                  | Extract<Item, null | undefined>
                )[]
              | Extract<T[K], null | undefined>
            : T[K]
          : NonNullable<T[K]> extends Record<string, unknown>
            ? NonNullable<Allowed[K]> extends Record<string, unknown>
              ? Exact<NonNullable<T[K]>, NonNullable<Allowed[K]>> | Extract<T[K], null | undefined>
              : T[K]
            : T[K]
      }
    : unknown)
type ExactUnion<T, Allowed> = T extends unknown ? Exact<T, Allowed> : never
type InvalidExactAlternative<T, Allowed> = T extends unknown
  ? T extends Exact<T, Allowed>
    ? never
    : true
  : never
type ValidInsertBatch<I extends readonly unknown[], S extends FieldShape> = [I[number]] extends [
  never,
]
  ? never
  : [I[number]] extends [InsertDocument<S>]
    ? [InvalidExactAlternative<I[number], InsertDocument<S>>] extends [never]
      ? readonly ExactUnion<I[number], InsertDocument<S>>[]
      : never
    : never
type ExactFilterValue<T, Allowed, Logical extends boolean = false> = T extends null | undefined
  ? T
  : T extends readonly (infer Item)[]
    ? [NonNullable<Allowed>] extends [readonly (infer AllowedItem)[]]
      ? readonly (Logical extends true
          ? ExactFilter<Item, AllowedItem>
          : ExactFilterValue<Item, AllowedItem>)[]
      : T
    : T extends Record<string, unknown>
      ? [Extract<Allowed, Record<string, unknown>>] extends [never]
        ? T
        : T &
            Record<Exclude<KeysOfUnion<T>, keyof Extract<Allowed, Record<string, unknown>>>, never>
      : T
type ValuesAtKey<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never
type ExactFilter<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, keyof Allowed>, never> &
  ([T] extends [Record<string, unknown>]
    ? {
        [K in KeysOfUnion<T> & keyof Allowed]?: K extends "$and" | "$or"
          ? ExactFilterValue<ValuesAtKey<T, K>, Allowed[K], true>
          : ExactFilterValue<ValuesAtKey<T, K>, Allowed[K]>
      }
    : unknown)
type ProjectionOptionConstraint<Option, S extends FieldShape> = Option extends unknown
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
type SortOptionConstraint<Option, S extends FieldShape> = false extends (
  Option extends unknown ? SortValueValid<ValuesAtKey<Option, "sort">, S> : never
)
  ? never
  : unknown
type SortValueValid<SortArg, S extends FieldShape> = [Exclude<SortArg, undefined>] extends [never]
  ? true
  : false extends (
        Exclude<SortArg, undefined> extends infer Alternative
          ? Alternative extends object
            ? {} extends Alternative
              ? false
              : Exclude<keyof Alternative, ScalarFieldPath<S>> extends never
                ? Exclude<Alternative[keyof Alternative], 1 | -1 | undefined> extends never
                  ? true
                  : false
                : false
            : false
          : never
      )
    ? false
    : true
type PageSizeLiteralValid<Value, Minimum extends 0 | 1> = [Exclude<Value, undefined>] extends [
  never,
]
  ? true
  : number extends Exclude<Value, undefined>
    ? true
    : Exclude<Value, undefined> extends number
      ? Extract<
          `${Exclude<Value, undefined>}`,
          `${number}.${number}` | `-${string}` | `${string}e-${string}` | `${string}E-${string}`
        > extends never
        ? Minimum extends 1
          ? 0 extends Exclude<Value, undefined>
            ? false
            : true
          : true
        : false
      : false
type PageSizeOptionConstraint<Option> = false extends (
  Option extends unknown
    ? PageSizeLiteralValid<ValuesAtKey<Option, "skip">, 0> extends true
      ? PageSizeLiteralValid<ValuesAtKey<Option, "limit">, 1>
      : false
    : never
)
  ? never
  : unknown
type ExactOptions<
  Args,
  Allowed = OperationOptions<FieldShape>,
  S extends FieldShape = FieldShape,
> = Args extends []
  ? []
  : Args extends [infer Option]
    ? [
        Option &
          Allowed &
          Record<Exclude<KeysOfUnion<Option>, keyof Allowed>, never> &
          ProjectionOptionConstraint<Option, S> &
          SortOptionConstraint<Option, S> &
          PageSizeOptionConstraint<Option>,
      ]
    : never
export interface FindQuery<S extends FieldShape, D = DocumentOf<S>> extends AsyncIterable<D> {
  toArray(): Promise<D[]>
}
export type Bound<S extends FieldShape> = {
  insertOne<const I extends InsertDocument<S>, const Args extends [] | [SessionOptions] = []>(
    input: Exact<I, InsertDocument<S>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<ObjectId>
  insertMany<
    const I extends readonly InsertDocument<S>[],
    const Args extends [] | [SessionOptions] = [],
  >(
    inputs: I & ValidInsertBatch<I, S>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<ObjectId[]>
  updateOne<
    const F extends Filter<S>,
    const U extends UpdateArgument<S>,
    const Args extends [] | [SessionOptions] = [],
  >(
    filter: F & AtLeastOne<Filter<S>> & NoInfer<ExactFilter<F, Filter<S>>>,
    update: U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdatePathsValid<U> &
      UpdateGuardsValid<S, F, U>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<UpdateResult>
  updateMany<
    const F extends Filter<S>,
    const U extends UpdateArgument<S>,
    const Args extends [] | [SessionOptions] = [],
  >(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    update: U &
      NoInfer<Exact<U, UpdateArgument<S>>> &
      UpdatePathsValid<U> &
      UpdateGuardsValid<S, F, U>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<UpdateResult>
  findOne<const F extends Filter<S>, const Args extends [] | [FindOneOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOneOptions<S>, S>>
  ): Promise<QueryDocument<S, Args> | null>
  find(): FindQuery<S>
  find<const F extends Filter<S>, const Args extends [] | [FindOptions<S>] = []>(
    filter: F & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, FindOptions<S>, S>>
  ): FindQuery<S, QueryDocument<S, Args>>
  countDocuments<const F, const Args extends [] | [SessionOptions] = []>(
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<number>
  distinct<
    const Path extends ScalarFieldPath<S>,
    const F,
    const Args extends [] | [SessionOptions] = [],
  >(
    path: Path,
    filter: F & Filter<S> & NoInfer<ExactFilter<F, Filter<S>>>,
    ...options: Args & NoInfer<ExactOptions<Args, SessionOptions>>
  ): Promise<DistinctValues<S, Path>>
}
export class MongoShapeValidationError extends Error {
  declare readonly storedPath?: string
  declare readonly rowIndex?: number

  constructor(details: {
    operation: string
    phase: "input" | "default" | "result"
    path: string
    reason: string
    expected: string
    actual: string
    storedPath?: string
  }) {
    super(
      `${details.operation} ${details.phase} validation failed at ${details.path}: expected ${details.expected}, got ${details.actual}`,
    )
    this.operation = details.operation
    this.phase = details.phase
    this.path = details.path
    this.reason = details.reason
    this.expected = details.expected
    this.actual = details.actual
    this.name = "MongoShapeValidationError"
    if (details.storedPath !== undefined && details.storedPath !== details.path)
      this.storedPath = details.storedPath
  }
  readonly operation: string
  readonly phase: "input" | "default" | "result"
  readonly path: string
  readonly reason: string
  readonly expected: string
  readonly actual: string
}

const actualKind = (value: unknown): string => {
  if (value === null) return "null"
  if (Array.isArray(value)) return "array"
  if (value instanceof ObjectId) return "ObjectId"
  if (value instanceof Decimal128) return "Decimal128"
  if (value instanceof UUID) return "UUID"
  if (value instanceof Binary) return "Binary"
  if (value instanceof Long) return "Long"
  return typeof value
}
const joinPath = (prefix: string, key: string): string => (prefix ? `${prefix}.${key}` : key)
const setOwn = <T>(target: Record<string, T>, key: string, value: T): void => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}
const typeMismatch = (
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
  expected: string,
  actual: string,
): MongoShapeValidationError =>
  new MongoShapeValidationError({
    operation,
    phase,
    path,
    reason: "typeMismatch",
    expected,
    actual,
    storedPath,
  })
const inputError = (
  path: string,
  reason: string,
  expected: string,
  actual: string,
  storedPath?: string,
  operation = "findOne",
): never => {
  throw new MongoShapeValidationError({
    operation,
    phase: "input",
    path,
    reason,
    expected,
    actual,
    ...(storedPath === undefined ? {} : { storedPath }),
  })
}
const batchError = (error: unknown, rowIndex: number): unknown => {
  if (error instanceof MongoShapeValidationError && error.rowIndex === undefined)
    Object.defineProperty(error, "rowIndex", { value: rowIndex, enumerable: true })
  return error
}
const withBatchRowIndex = <T>(rowIndex: number, validate: () => T): T => {
  try {
    return validate()
  } catch (error) {
    throw batchError(error, rowIndex)
  }
}
function assertAcknowledgedConcern(
  concern: DriverCollection["writeConcern"],
  session: ClientSession | undefined,
  operation: "insertOne" | "insertMany" | "updateOne" | "updateMany",
): void {
  if (concern?.w === 0 && !session?.inTransaction()) {
    inputError(
      "writeConcern",
      "unacknowledgedWrite",
      "acknowledged write concern",
      "unacknowledged",
      undefined,
      operation,
    )
  }
}
function assertAcknowledgedResult(
  result: { acknowledged: boolean },
  operation: "insertOne" | "insertMany" | "updateOne" | "updateMany",
): void {
  if (!result.acknowledged) {
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result",
      reason: "unacknowledged",
      expected: "acknowledged write",
      actual: "unacknowledged",
    })
  }
}
const plainRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}
const ownKeys = (value: object): (string | symbol)[] => Reflect.ownKeys(value)
function arrayItems(
  value: readonly unknown[],
  operation: string,
  phase: "input" | "default" | "result",
  path: string,
  storedPath: string,
  visit?: (item: unknown, index: number) => void,
): unknown[] {
  const keys = ownKeys(value)
  const hasExtraKey = keys.some(
    (key) =>
      typeof key !== "string" ||
      (key !== "length" && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)),
  )
  if (hasExtraKey) {
    throw new MongoShapeValidationError({
      operation,
      phase,
      path,
      ...(storedPath === path ? {} : { storedPath }),
      reason: "invalidArray",
      expected: "dense array without extra properties",
      actual: "array",
    })
  }
  const items: unknown[] = []
  for (let index = 0; index < value.length; index++) {
    const readItem = (): unknown => {
      if (!Object.hasOwn(value, index)) {
        throw new MongoShapeValidationError({
          operation,
          phase,
          path: `${path}.${index}`,
          storedPath: `${storedPath}.${index}`,
          reason: "sparseArray",
          expected: "array element",
          actual: "missing",
        })
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
      if (!descriptor || !("value" in descriptor)) {
        throw new MongoShapeValidationError({
          operation,
          phase,
          path: `${path}.${index}`,
          storedPath: `${storedPath}.${index}`,
          reason: "invalidArrayElement",
          expected: "data property",
          actual: "accessor",
        })
      }
      return descriptor.value
    }
    const item = visit ? withBatchRowIndex(index, readItem) : readItem()
    items.push(item)
    visit?.(item, index)
  }
  return items
}
const ownDataSnapshot = (
  value: Record<string, unknown>,
  operation: string,
  label: string,
  phase: "input" | "default" = "input",
  storedPath?: string,
  fields?: FieldShape,
): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      throw new MongoShapeValidationError({
        operation,
        phase,
        path: label,
        reason: "unsupportedKey",
        expected: "string keys",
        actual: "symbol",
        ...(storedPath ? { storedPath } : {}),
      })
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const path = label === "input" ? key : `${label}.${key}`
      const mapped = fields?.[key]?.storedName ?? key
      const fullStored = storedPath ? `${storedPath}.${mapped}` : mapped
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "invalidInput",
        expected: "data property",
        actual: "accessor",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    snapshot[key] = descriptor.value
  }
  return snapshot
}
function readOptionValues(
  options: OperationOptions<FieldShape> | SessionOptions | undefined,
  operation: string,
  allowed: readonly string[],
): Record<string, unknown> | undefined {
  if (options === undefined) return undefined
  if (!plainRecord(options)) {
    inputError(
      "options",
      "invalidOptions",
      "plain object",
      actualKind(options),
      undefined,
      operation,
    )
  }
  const values = ownDataSnapshot(options, operation, "options")
  for (const key of Object.keys(values)) {
    if (!allowed.includes(key)) {
      inputError(
        key,
        "unsupportedOption",
        allowed.join(" or "),
        actualKind(values[key]),
        undefined,
        operation,
      )
    }
  }
  if (Object.hasOwn(values, "session") && !(values.session instanceof ClientSession)) {
    inputError(
      "session",
      "invalidOption",
      "ClientSession",
      actualKind(values.session),
      undefined,
      operation,
    )
  }
  return values
}
function validateOptions(
  options: SessionOptions | undefined,
  operation: string,
): ClientSession | undefined {
  return readOptionValues(options, operation, ["session"])?.session as ClientSession | undefined
}
function validateReadOptions(
  options: FindOptions<FieldShape> | undefined,
  fields: FieldShape,
  operation: "find" | "findOne",
): {
  driverOptions: {
    session?: ClientSession
    projection?: Record<string, 0 | 1>
    sort?: Map<string, 1 | -1>
    skip?: number
    limit?: number
  }
  selectedFields: FieldShape
} {
  const values = readOptionValues(options, operation, [
    "session",
    "projection",
    "sort",
    ...(operation === "find" ? ["skip", "limit"] : []),
  ])
  if (values === undefined) return { driverOptions: {}, selectedFields: fields }
  const session = values.session as ClientSession | undefined
  const projection = Object.hasOwn(values, "projection")
    ? mapProjection(fields, values.projection, operation)
    : undefined
  const sort = Object.hasOwn(values, "sort") ? mapSort(fields, values.sort, operation) : undefined
  const skip = Object.hasOwn(values, "skip")
    ? validatePageSize(values.skip, "skip", operation, 0)
    : undefined
  const limit = Object.hasOwn(values, "limit")
    ? validatePageSize(values.limit, "limit", operation, 1)
    : undefined
  return {
    driverOptions: {
      ...(session ? { session } : {}),
      ...(projection ? { projection: projection.stored } : {}),
      ...(sort ? { sort } : {}),
      ...(skip === undefined ? {} : { skip }),
      ...(limit === undefined ? {} : { limit }),
    },
    selectedFields: projection?.selectedFields ?? fields,
  }
}
function validatePageSize(
  value: unknown,
  path: "skip" | "limit",
  operation: "find" | "findOne",
  minimum: number,
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
    return inputError(
      path,
      "invalidPageSize",
      minimum === 0 ? "nonnegative integer" : "positive integer",
      actualKind(value),
      undefined,
      operation,
    )
  }
  return value
}
function mapSort(
  fields: FieldShape,
  value: unknown,
  operation: "find" | "findOne",
): Map<string, 1 | -1> {
  if (!plainRecord(value))
    return inputError(
      "sort",
      "invalidSort",
      "plain object",
      actualKind(value),
      undefined,
      operation,
    )
  const mapped = new Map<string, 1 | -1>()
  if (ownKeys(value).length === 0)
    inputError(
      "sort",
      "emptySort",
      "one or more scalar field paths",
      "object",
      undefined,
      operation,
    )
  for (const [path, direction] of filterEntries(
    value,
    operation,
    "sort",
    undefined,
    fields,
    "invalidSort",
  )) {
    const resolved = resolveFilterPath(
      fields,
      path,
      operation,
      `sort.${path}`,
      "string",
      "unsupportedSort",
    )
    if (resolved.field.kind === "object" || resolved.field.kind === "array")
      inputError(
        `sort.${path}`,
        "unsupportedSort",
        "scalar field path",
        resolved.field.kind,
        resolved.storedPath === path ? undefined : resolved.storedPath,
        operation,
      )
    if (direction !== 1 && direction !== -1)
      inputError(
        `sort.${path}`,
        "invalidSortDirection",
        "1 or -1",
        actualKind(direction),
        resolved.storedPath === path ? undefined : resolved.storedPath,
        operation,
      )
    mapped.set(resolved.storedPath, direction as 1 | -1)
  }
  return mapped
}
function mapProjection(
  fields: FieldShape,
  value: unknown,
  operation: "find" | "findOne",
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
  for (const [path, flag] of filterEntries(value, operation, "projection", undefined, fields)) {
    hasSelection = true
    const resolved = resolveFilterPath(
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
function validateStoredDocument<S extends FieldShape>(
  fields: S,
  raw: Record<string, unknown>,
  operation: string,
  phase: "input" | "result",
  prefix = "",
  storedPrefix = "",
): DocumentOf<S> {
  const outputEntries: [string, unknown][] = []
  for (const [key, field] of Object.entries(fields)) {
    const stored = field.storedName ?? key
    const path = joinPath(prefix, key)
    const fullStored = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(raw, stored)) {
      if (field.isOptional) continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(fullStored === path ? {} : { storedPath: fullStored }),
      })
    }
    const value: unknown = raw[stored]
    if (value === null && field.isNullable) {
      outputEntries.push([key, null])
      continue
    }
    const checked = validateFieldValue(field, value, path, fullStored, operation, phase)
    outputEntries.push([key, checked])
  }
  return Object.fromEntries(outputEntries) as DocumentOf<S>
}
function validateFieldValue(
  field: FieldShape[string],
  value: unknown,
  key: string,
  stored: string,
  operation: string,
  phase: "input" | "result",
): unknown {
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, key, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, key, stored).map((item, index) => {
      const itemPath = `${key}.${index}`
      const itemStored = `${stored}.${index}`
      if (item === null && element.isNullable) return null
      return validateFieldValue(element, item, itemPath, itemStored, operation, phase)
    })
  }
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, key, stored, "object", actualKind(value))
    return validateStoredDocument(field.children, value, operation, phase, key, stored)
  }
  if (!matchesField(field.kind, value, field.choices)) {
    throw typeMismatch(operation, phase, key, stored, field.kind, actualKind(value))
  }
  return value
}

function preflightValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  stored: string,
  operation: string,
  phase: "input" | "default",
): unknown {
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      throw typeMismatch(operation, phase, path, stored, "object", actualKind(value))
    return preflightDocument(field.children, value, operation, phase, path, stored)
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      throw typeMismatch(operation, phase, path, stored, "array", actualKind(value))
    const element = field.element
    return arrayItems(value, operation, phase, path, stored).map((item, index) =>
      preflightValue(element, item, `${path}.${index}`, `${stored}.${index}`, operation, phase),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    throw typeMismatch(operation, phase, path, stored, field.kind, actualKind(value))
  return phase === "default" ? cloneScalarValue(field, value) : value
}

function preflightDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  phase: "input" | "default",
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const fullPath = pathPrefix || "input"
  const fullStoredPrefix = storedPrefix || undefined
  const snapshot = ownDataSnapshot(input, operation, fullPath, phase, fullStoredPrefix, fields)
  for (const key of Object.keys(snapshot)) {
    if (!Object.hasOwn(fields, key)) {
      const path = joinPath(pathPrefix, key)
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "unknownField",
        expected: "declared field",
        actual: actualKind(snapshot[key]),
      })
    }
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(snapshot, key)) {
      if (
        field.hasDefault ||
        field.isOptional ||
        field.isNullable ||
        (!pathPrefix && (field.storedName ?? key) === "_id")
      )
        continue
      throw new MongoShapeValidationError({
        operation,
        phase,
        path,
        reason: "missingField",
        expected: field.kind,
        actual: "missing",
        ...(storedPath === path ? {} : { storedPath }),
      })
    }
    const value = snapshot[key]
    copy[key] = preflightValue(field, value, path, storedPath, operation, phase)
  }
  return copy
}

function cloneScalarValue(field: FieldShape[string], value: unknown): unknown {
  if (value === null || typeof value !== "object") return value
  if (field.kind === "date" && value instanceof Date) return new Date(value.getTime())
  if (field.kind === "objectId" && value instanceof ObjectId)
    return new ObjectId(Buffer.from(value.id))
  if (field.kind === "decimal128" && value instanceof Decimal128)
    return new Decimal128(Buffer.from(value.bytes))
  if (field.kind === "binary" && value instanceof Binary)
    return new Binary(Buffer.from(value.buffer.subarray(0, value.position)), value.sub_type)
  if (field.kind === "uuid" && value instanceof UUID) return new UUID(Buffer.from(value.id))
  return value
}

function prepareDocument(
  fields: FieldShape,
  input: Record<string, unknown>,
  operation: string,
  pathPrefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, field] of Object.entries(fields)) {
    const path = joinPath(pathPrefix, key)
    const stored = field.storedName ?? key
    const storedPath = joinPath(storedPrefix, stored)
    if (!Object.hasOwn(input, key)) {
      if (field.hasDefault) {
        let raw = field.defaultValue
        if (typeof raw === "function") {
          if (raw.constructor?.name === "AsyncFunction") {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "async factory",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          if (raw.length !== 0) {
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "zero-argument synchronous factory",
              actual: "factory with required arguments",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
          raw = (raw as () => unknown)()
          if (raw instanceof Promise) {
            void raw.catch(() => {})
            throw new MongoShapeValidationError({
              operation,
              phase: "default",
              path,
              reason: "invalidDefault",
              expected: "synchronous default",
              actual: "promise",
              ...(storedPath === path ? {} : { storedPath }),
            })
          }
        }
        const checked = preflightDocument(
          { [key]: field } as FieldShape,
          { [key]: raw },
          operation,
          "default",
          pathPrefix,
          storedPrefix,
        )
        const preparedValue = checked[key]
        output[stored] = prepareFieldValue(field, preparedValue, operation, path, storedPath)
      } else if ((!pathPrefix && stored === "_id") || field.isOptional) continue
      else if (field.isNullable) output[stored] = null
      continue
    }
    const value = input[key]
    output[stored] = prepareFieldValue(field, value, operation, path, storedPath)
  }
  return output
}

function prepareFieldValue(
  field: FieldShape[string],
  value: unknown,
  operation: string,
  path: string,
  stored: string,
): unknown {
  if (value === null) return null
  if (field.kind === "object" && field.children && plainRecord(value))
    return prepareDocument(field.children, value, operation, path, stored)
  if (field.kind === "array" && field.element && Array.isArray(value)) {
    const element = field.element
    return value.map((item, index) =>
      prepareFieldValue(element, item, operation, `${path}.${index}`, `${stored}.${index}`),
    )
  }
  return value
}

const bsonReadOptions = {
  useBigInt64: false,
  promoteLongs: true,
  promoteValues: true,
  promoteBuffers: false,
  raw: false,
} as const
const scalarFilterOperators = {
  $eq: "value",
  $ne: "value",
  $in: "list",
  $nin: "list",
  $lt: "ordered",
  $lte: "ordered",
  $gt: "ordered",
  $gte: "ordered",
} as const

type FilterOperation =
  | "find"
  | "findOne"
  | "countDocuments"
  | "distinct"
  | "updateOne"
  | "updateMany"

function* filterEntries(
  value: Record<string, unknown>,
  operation: FilterOperation,
  path: string,
  storedPath?: string,
  fields?: FieldShape,
  accessorReason = "invalidFilter",
): IterableIterator<[string, unknown]> {
  for (const key of ownKeys(value)) {
    if (typeof key !== "string") {
      inputError(path || "filter", "unsupportedKey", "string keys", "symbol", storedPath, operation)
      continue
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) {
      const appPath = path ? joinPath(path, key) : key
      let fullStored: string | undefined
      if (storedPath && key.startsWith("$")) fullStored = joinPath(storedPath, key)
      else if (fields) {
        try {
          const resolved = resolveFilterPath(fields, key, operation, appPath, "accessor")
          const mapped = storedPath
            ? joinPath(storedPath, resolved.storedPath)
            : resolved.storedPath
          if (mapped !== appPath) fullStored = mapped
        } catch (error) {
          if (!(error instanceof MongoShapeValidationError)) throw error
        }
      }
      inputError(
        appPath,
        accessorReason,
        "data property",
        "accessor",
        fullStored === appPath ? undefined : fullStored,
        operation,
      )
      continue
    }
    yield [key, descriptor.value]
  }
}

function resolveFilterPath(
  fields: FieldShape,
  schemaPath: string,
  operation: FilterOperation,
  errorPath: string,
  actual: string,
  arrayPathReason = "unsupportedFilter",
): { field: FieldShape[string]; storedPath: string; parents: FieldShape[string][] } {
  const parts = schemaPath.split(".")
  let current = fields
  let storedPath = ""
  const parents: FieldShape[string][] = []
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!
    const field = Object.hasOwn(current, part) ? current[part] : undefined
    if (!field)
      return inputError(
        errorPath,
        "unknownField",
        "declared field path",
        actual,
        undefined,
        operation,
      )
    storedPath = joinPath(storedPath, field.storedName ?? part)
    if (index < parts.length - 1) {
      if (field.kind === "array")
        inputError(
          errorPath,
          arrayPathReason,
          "path that does not cross an array",
          "array path",
          storedPath,
          operation,
        )
      if (field.kind !== "object" || !field.children)
        return inputError(
          errorPath,
          "unknownField",
          "declared field path",
          actual,
          undefined,
          operation,
        )
      current = field.children
      parents.push(field)
    }
  }
  return { field: current[parts.at(-1)!]!, storedPath, parents }
}

function mapFilter(
  fields: FieldShape,
  filter: Record<string, unknown>,
  operation: FilterOperation,
  cloneScalars: boolean,
  prefix = "",
  storedPrefix = "",
): Record<string, unknown> {
  const mappedEntries: [string, unknown][] = []
  const expressions: Record<string, unknown>[] = []
  for (const [key, candidate] of filterEntries(
    filter,
    operation,
    prefix,
    storedPrefix || undefined,
    fields,
  )) {
    const path = joinPath(prefix, key)
    const storedPath = joinPath(storedPrefix, key)
    if (key === "$and" || key === "$or") {
      if (!Array.isArray(candidate) || candidate.length === 0)
        inputError(
          path,
          "invalidFilter",
          "non-empty array of filters",
          actualKind(candidate),
          undefined,
          operation,
        )
      const branches = arrayItems(candidate as unknown[], operation, "input", path, storedPath)
      mappedEntries.push([
        key,
        branches.map((branch, index) => {
          if (!plainRecord(branch))
            inputError(
              `${path}.${index}`,
              "invalidFilter",
              "plain object",
              actualKind(branch),
              undefined,
              operation,
            )
          return mapFilter(
            fields,
            branch as Record<string, unknown>,
            operation,
            cloneScalars,
            `${path}.${index}`,
            `${storedPath}.${index}`,
          )
        }),
      ])
      continue
    }
    const resolved = resolveFilterPath(fields, key, operation, path, actualKind(candidate))
    const { field } = resolved
    const stored = resolved.storedPath
    const fullStored = joinPath(storedPrefix, stored)
    const validate = (value: unknown, operator: string, allowNull = false): unknown => {
      if (
        !(allowNull && value === null && field.isNullable) &&
        !matchesField(field.kind, value, field.choices)
      )
        inputError(
          `${path}${operator}`,
          "typeMismatch",
          field.kind,
          actualKind(value),
          `${fullStored}${operator}`,
          operation,
        )
      return cloneScalars ? cloneScalarValue(field, value) : value
    }
    if (!plainRecord(candidate)) {
      if (field.kind === "object" || field.kind === "array") {
        if (candidate === null && field.kind === "object" && field.isNullable) {
          mappedEntries.push([stored, null])
          continue
        }
        inputError(
          path,
          "unsupportedFilter",
          field.kind === "object" ? "null or field condition" : "array field condition",
          actualKind(candidate),
          fullStored,
          operation,
        )
      }
      mappedEntries.push([stored, validate(candidate, "", true)])
      continue
    }
    const operators: [string, unknown][] = []
    let hasSpecialCondition = false
    for (const [operator, value] of filterEntries(candidate, operation, path, fullStored)) {
      if (operator === "$hasValue") {
        if (field.kind !== "object" || value !== true)
          inputError(
            `${path}.$hasValue`,
            "unsupportedOperator",
            "literal true on an embedded document",
            actualKind(value),
            `${fullStored}.$hasValue`,
            operation,
          )
        expressions.push({ [stored]: { $exists: true, $ne: null } })
        hasSpecialCondition = true
        continue
      }
      if (operator === "$isNull") {
        if (!field.isNullable || value !== true)
          inputError(
            `${path}.$isNull`,
            "unsupportedOperator",
            "literal true on a nullable field",
            actualKind(value),
            `${fullStored}.$isNull`,
            operation,
          )
        expressions.push({ $expr: { $eq: [{ $type: `$${stored}` }, "null"] } })
        hasSpecialCondition = true
        continue
      }
      if (operator === "$contains") {
        if (
          field.kind !== "array" ||
          !field.element ||
          field.element.kind === "object" ||
          field.element.kind === "array"
        )
          return inputError(
            `${path}.$contains`,
            "unsupportedOperator",
            "scalar array element condition",
            actualKind(value),
            `${fullStored}.$contains`,
            operation,
          )
        const element = field.element
        const validated =
          value === null && element.isNullable
            ? null
            : matchesField(element.kind, value, element.choices)
              ? cloneScalars
                ? cloneScalarValue(element, value)
                : value
              : inputError(
                  `${path}.$contains`,
                  "typeMismatch",
                  element.kind,
                  actualKind(value),
                  `${fullStored}.$contains`,
                  operation,
                )
        operators.push(["$elemMatch", { $eq: validated }])
        hasSpecialCondition = true
        continue
      }
      if (operator === "$exists") {
        if (typeof value !== "boolean")
          inputError(
            `${path}.$exists`,
            "typeMismatch",
            "boolean",
            actualKind(value),
            `${fullStored}.$exists`,
            operation,
          )
        operators.push([operator, value])
        continue
      }
      if (field.kind === "object" || field.kind === "array") {
        if (
          (operator === "$eq" || operator === "$ne") &&
          value === null &&
          field.isNullable &&
          field.kind !== "array"
        ) {
          operators.push([operator, null])
          continue
        }
        inputError(
          path,
          field.kind === "object" ? "unsupportedFilter" : "unsupportedOperator",
          field.kind === "object"
            ? "null or field presence condition"
            : "presence or null condition",
          actualKind(value),
          fullStored,
          operation,
        )
      }
      const operatorKind = Object.hasOwn(scalarFilterOperators, operator)
        ? scalarFilterOperators[operator as keyof typeof scalarFilterOperators]
        : undefined
      if (operatorKind !== undefined) {
        if (
          operatorKind === "ordered" &&
          !["number", "decimal128", "date", "string", "oneOf"].includes(field.kind)
        )
          inputError(
            `${path}.${operator}`,
            "unsupportedOperator",
            "ordered scalar field",
            actualKind(value),
            `${fullStored}.${operator}`,
            operation,
          )
        if (operatorKind === "list") {
          if (!Array.isArray(value))
            inputError(
              `${path}.${operator}`,
              "typeMismatch",
              "array",
              actualKind(value),
              `${fullStored}.${operator}`,
              operation,
            )
          operators.push([
            operator,
            arrayItems(
              value as unknown[],
              operation,
              "input",
              `${path}.${operator}`,
              `${fullStored}.${operator}`,
            ).map((item, index) => validate(item, `.${operator}.${index}`)),
          ])
        } else
          operators.push([
            operator,
            validate(value, `.${operator}`, operator === "$eq" || operator === "$ne"),
          ])
        continue
      }
      inputError(
        `${path}.${operator}`,
        "unsupportedOperator",
        "supported scalar operator",
        actualKind(value),
        `${fullStored}.${operator}`,
        operation,
      )
    }
    if (operators.length === 0 && !hasSpecialCondition)
      inputError(
        path,
        "invalidFilter",
        "non-empty scalar condition",
        "object",
        fullStored,
        operation,
      )
    if (operators.length > 0) mappedEntries.push([stored, Object.fromEntries(operators)])
  }
  const mapped = Object.fromEntries(mappedEntries)
  return expressions.length > 0 ? { $and: [mapped, ...expressions] } : mapped
}

function prepareFilteredRead(
  fields: FieldShape,
  filter: Filter<FieldShape>,
  options: SessionOptions | undefined,
  operation: "countDocuments" | "distinct",
): { session: ClientSession | undefined; mappedFilter: Record<string, unknown> } {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const session = validateOptions(options, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  return { session, mappedFilter }
}

function mapUpdate(
  fields: FieldShape,
  update: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
  unconditionalGuards: ReadonlyMap<string, { hasValue: boolean; notNull: boolean }>,
): Record<string, unknown> {
  if (!plainRecord(update))
    inputError(
      "update",
      "invalidUpdate",
      "operator document",
      actualKind(update),
      undefined,
      operation,
    )
  const entries = ownDataSnapshot(update, operation, "update", "input")
  if (Object.keys(entries).length === 0)
    inputError(
      "update",
      "emptyUpdate",
      "non-empty update operators",
      "empty object",
      undefined,
      operation,
    )
  const mapped: Record<string, Record<string, unknown>> = Object.create(null) as Record<
    string,
    Record<string, unknown>
  >
  const usedPaths: string[] = []
  for (const [operator, values] of Object.entries(entries)) {
    if (operator !== "$set" && operator !== "$unset" && operator !== "$inc")
      inputError(
        `update.${operator}`,
        "unsupportedOperator",
        "$set, $unset or $inc",
        "string",
        undefined,
        operation,
      )
    if (!plainRecord(values))
      inputError(
        `update.${operator}`,
        "invalidUpdate",
        "plain object",
        actualKind(values),
        undefined,
        operation,
      )
    const snapshot = ownDataSnapshot(
      values as Record<string, unknown>,
      operation,
      `update.${operator}`,
      "input",
    )
    if (Object.keys(snapshot).length === 0)
      inputError(
        `update.${operator}`,
        "emptyUpdate",
        "non-empty field changes",
        "empty object",
        undefined,
        operation,
      )
    const mappedValues: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [path, value] of Object.entries(snapshot)) {
      const resolved = resolveFilterPath(
        fields,
        path,
        operation,
        `update.${operator}.${path}`,
        "string",
        "unsupportedUpdatePath",
      )
      const field = resolved.field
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
        if (
          (parent.isOptional || parent.isNullable) &&
          !(
            unconditionalGuards.get(storedParentPath)?.hasValue ||
            (parent.isNullable && unconditionalGuards.get(storedParentPath)?.notNull)
          )
        )
          inputError(
            path,
            "unsafeNestedUpdate",
            `unconditional value condition on ${parentPath}`,
            "optional or nullable parent",
            fieldStoredPath,
            operation,
          )
      }
      if (operator === "$unset") {
        if (!field.isOptional || value !== 1)
          inputError(
            path,
            "unsupportedUnset",
            "optional field and value 1",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = ""
        continue
      }
      if (operator === "$inc") {
        if (
          (field.kind !== "number" && field.kind !== "decimal128") ||
          field.isNullable ||
          field.isOptional
        )
          inputError(
            path,
            "unsupportedIncrement",
            "required non-nullable number or Decimal128 field",
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        if (!matchesField(field.kind, value))
          inputError(
            path,
            "typeMismatch",
            field.kind,
            actualKind(value),
            fieldStoredPath,
            operation,
          )
        mappedValues[resolved.storedPath] = value
        continue
      }
      mappedValues[resolved.storedPath] = prepareUpdateFieldValue(
        field,
        value,
        path,
        resolved.storedPath,
        operation,
      )
    }
    mapped[operator] = mappedValues
  }
  return mapped
}

function collectUnconditionalParentGuards(
  mappedFilter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
): Map<string, { hasValue: boolean; notNull: boolean }> {
  const guards = new Map<string, { hasValue: boolean; notNull: boolean }>()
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
      if (operators.$hasValue === true || operators.$ne === null) {
        const guard = guards.get(path) ?? { hasValue: false, notNull: false }
        guard.hasValue ||=
          operators.$hasValue === true || (operators.$exists === true && operators.$ne === null)
        guard.notNull ||= operators.$ne === null
        guards.set(path, guard)
      }
    }
  }
  visit(mappedFilter)
  return guards
}

function prepareUpdateFieldValue(
  field: FieldShape[string],
  value: unknown,
  path: string,
  storedPath: string,
  operation: "updateOne" | "updateMany",
): unknown {
  const errorStoredPath = storedPath === path ? undefined : storedPath
  if (value === null && field.isNullable) return null
  if (field.kind === "object" && field.children) {
    if (!plainRecord(value))
      inputError(path, "typeMismatch", "object", actualKind(value), errorStoredPath, operation)
    const snapshot = ownDataSnapshot(
      value as Record<string, unknown>,
      operation,
      path,
      "input",
      storedPath,
      field.children,
    )
    for (const key of Object.keys(snapshot))
      if (!Object.hasOwn(field.children, key))
        inputError(
          `${path}.${key}`,
          "unknownField",
          "declared field",
          actualKind(snapshot[key]),
          undefined,
          operation,
        )
    const mapped: Record<string, unknown> = Object.create(null) as Record<string, unknown>
    for (const [key, child] of Object.entries(field.children)) {
      const childPath = joinPath(path, key)
      const childStored = joinPath(storedPath, child.storedName ?? key)
      if (!Object.hasOwn(snapshot, key)) {
        if (child.isOptional) continue
        throw new MongoShapeValidationError({
          operation,
          phase: "input",
          path: childPath,
          reason: "missingField",
          expected: child.kind,
          actual: "missing",
          ...(childStored === childPath ? {} : { storedPath: childStored }),
        })
      }
      mapped[child.storedName ?? key] = prepareUpdateFieldValue(
        child,
        snapshot[key],
        childPath,
        childStored,
        operation,
      )
    }
    return mapped
  }
  if (field.kind === "array" && field.element) {
    if (!Array.isArray(value))
      inputError(path, "typeMismatch", "array", actualKind(value), errorStoredPath, operation)
    return arrayItems(value as readonly unknown[], operation, "input", path, storedPath).map(
      (item, index) =>
        prepareUpdateFieldValue(
          field.element!,
          item,
          `${path}.${index}`,
          `${storedPath}.${index}`,
          operation,
        ),
    )
  }
  if (!matchesField(field.kind, value, field.choices))
    inputError(path, "typeMismatch", field.kind, actualKind(value), errorStoredPath, operation)
  return value
}

function assertUpdateResult(
  result: { acknowledged: boolean; matchedCount: number; modifiedCount: number },
  operation: "updateOne" | "updateMany",
): UpdateResult {
  assertAcknowledgedResult(result, operation)
  if (typeof result.matchedCount !== "number" || typeof result.modifiedCount !== "number")
    throw new MongoShapeValidationError({
      operation,
      phase: "result",
      path: "result",
      reason: "invalidUpdateResult",
      expected: "numeric matchedCount and modifiedCount",
      actual: "invalid counts",
    })
  return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount }
}

async function executeUpdate(
  fields: FieldShape,
  native: Pick<DriverCollection, "updateOne" | "updateMany" | "writeConcern">,
  filter: Filter<FieldShape>,
  update: unknown,
  options: SessionOptions | undefined,
  operation: "updateOne" | "updateMany",
): Promise<UpdateResult> {
  if (!plainRecord(filter))
    inputError("filter", "invalidFilter", "plain object", actualKind(filter), undefined, operation)
  const session = validateOptions(options, operation)
  assertAcknowledgedConcern(native.writeConcern, session, operation)
  const mappedFilter = mapFilter(fields, filter, operation, false)
  const unconditionalGuards = collectUnconditionalParentGuards(mappedFilter, operation)
  const mappedUpdate = mapUpdate(
    fields,
    update as Record<string, unknown>,
    operation,
    unconditionalGuards,
  )
  if (operation === "updateOne" && !hasFilterCondition(mappedFilter, operation))
    inputError("filter", "emptyFilter", "non-empty filter", "empty object", undefined, operation)
  const result =
    operation === "updateOne"
      ? session
        ? await native.updateOne(mappedFilter, mappedUpdate, { session })
        : await native.updateOne(mappedFilter, mappedUpdate)
      : session
        ? await native.updateMany(mappedFilter, mappedUpdate, { session })
        : await native.updateMany(mappedFilter, mappedUpdate)
  return assertUpdateResult(result, operation)
}

function hasFilterCondition(
  filter: Record<string, unknown>,
  operation: "updateOne" | "updateMany",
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

export function createBoundCollection<S extends FieldShape>(
  fields: S,
  native: Pick<
    DriverCollection,
    | "find"
    | "findOne"
    | "countDocuments"
    | "distinct"
    | "insertOne"
    | "insertMany"
    | "updateOne"
    | "updateMany"
    | "writeConcern"
  >,
): Bound<S> {
  return {
    async insertOne(input: InsertDocument<S>, options?: SessionOptions): Promise<ObjectId> {
      if (arguments.length > 2) {
        inputError(
          "arguments",
          "unsupportedArguments",
          "input and options",
          actualKind(arguments[2]),
          undefined,
          "insertOne",
        )
      }
      if (!plainRecord(input))
        inputError(
          "input",
          "invalidInput",
          "plain object",
          actualKind(input),
          undefined,
          "insertOne",
        )
      const session = validateOptions(options, "insertOne")
      assertAcknowledgedConcern(native.writeConcern, session, "insertOne")
      const supplied = preflightDocument(
        fields,
        input as Record<string, unknown>,
        "insertOne",
        "input",
      )
      const prepared = prepareDocument(fields, supplied, "insertOne")
      const idField = Object.entries(fields).find(
        ([key, field]) => (field.storedName ?? key) === "_id",
      )
      if (!idField) throw new TypeError("Collection definition has no root ID")
      const rootKey = idField[0]
      const rootId = Object.hasOwn(supplied, rootKey)
        ? (supplied[rootKey] as ObjectId)
        : new ObjectId()
      prepared._id = rootId
      const document = prepared
      validateStoredDocument(fields, document, "insertOne", "input")
      const result = session
        ? await native.insertOne(document, { session })
        : await native.insertOne(document)
      assertAcknowledgedResult(result, "insertOne")
      return rootId
    },
    async insertMany(
      inputs: readonly InsertDocument<S>[],
      options?: SessionOptions,
    ): Promise<ObjectId[]> {
      if (arguments.length > 2) {
        inputError(
          "arguments",
          "unsupportedArguments",
          "inputs and options",
          actualKind(arguments[2]),
          undefined,
          "insertMany",
        )
      }
      if (!Array.isArray(inputs))
        inputError(
          "inputs",
          "invalidInput",
          "nonempty array",
          actualKind(inputs),
          undefined,
          "insertMany",
        )
      if (inputs.length === 0)
        inputError("inputs", "emptyBatch", "nonempty array", "empty array", undefined, "insertMany")
      const session = validateOptions(options, "insertMany")
      assertAcknowledgedConcern(native.writeConcern, session, "insertMany")
      // Validate every caller supplied value before invoking any insert default.
      const supplied: Record<string, unknown>[] = []
      arrayItems(inputs, "insertMany", "input", "inputs", "inputs", (input, rowIndex) =>
        supplied.push(
          withBatchRowIndex(rowIndex, () => {
            if (!plainRecord(input))
              return inputError(
                `inputs.${rowIndex}`,
                "invalidInput",
                "plain object",
                actualKind(input),
                undefined,
                "insertMany",
              )
            return preflightDocument(fields, input, "insertMany", "input")
          }),
        ),
      )
      const idField = Object.entries(fields).find(
        ([key, field]) => (field.storedName ?? key) === "_id",
      )
      if (!idField) throw new TypeError("Collection definition has no root ID")
      const rootKey = idField[0]
      const documents = supplied.map<Record<string, unknown>>((item, rowIndex) =>
        withBatchRowIndex(rowIndex, () => {
          const prepared = prepareDocument(fields, item, "insertMany")
          const rootId = Object.hasOwn(item, rootKey) ? (item[rootKey] as ObjectId) : new ObjectId()
          prepared._id = rootId
          validateStoredDocument(fields, prepared, "insertMany", "input")
          return prepared
        }),
      )
      const result = session
        ? await native.insertMany(documents, { session, ordered: true })
        : await native.insertMany(documents, { ordered: true })
      assertAcknowledgedResult(result, "insertMany")
      return supplied.map((_, index) => result.insertedIds[index]!)
    },
    async updateOne(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: SessionOptions,
    ): Promise<UpdateResult> {
      if (arguments.length > 3)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter, update and options",
          actualKind(arguments[3]),
          undefined,
          "updateOne",
        )
      return executeUpdate(fields, native, filter, update, options, "updateOne")
    },
    async updateMany(
      filter: Filter<S>,
      update: UpdateArgument<S>,
      options?: SessionOptions,
    ): Promise<UpdateResult> {
      if (arguments.length > 3)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter, update and options",
          actualKind(arguments[3]),
          undefined,
          "updateMany",
        )
      return executeUpdate(fields, native, filter, update, options, "updateMany")
    },
    async findOne(filter: Filter<S>, options?: FindOneOptions<S>): Promise<DocumentOf<S> | null> {
      if (arguments.length > 2)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
        )
      if (!plainRecord(filter))
        inputError("filter", "invalidFilter", "plain object", actualKind(filter))
      const { driverOptions, selectedFields } = validateReadOptions(options, fields, "findOne")
      const mappedFilter = mapFilter(fields, filter, "findOne", false)
      const raw = await native.findOne(mappedFilter, {
        ...driverOptions,
        ...bsonReadOptions,
      })
      if (raw === null) return null
      return validateStoredDocument(selectedFields, raw, "findOne", "result") as DocumentOf<S>
    },
    async countDocuments(filter: Filter<S>, options?: SessionOptions): Promise<number> {
      if (arguments.length > 2)
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
          undefined,
          "countDocuments",
        )
      const { session, mappedFilter } = prepareFilteredRead(
        fields,
        filter,
        options,
        "countDocuments",
      )
      const result = await native.countDocuments(mappedFilter, {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      if (typeof result !== "number") {
        throw new MongoShapeValidationError({
          operation: "countDocuments",
          phase: "result",
          path: "result",
          reason: "typeMismatch",
          expected: "number",
          actual: actualKind(result),
        })
      }
      return result
    },
    async distinct(path: string, filter: Filter<S>, options?: SessionOptions): Promise<unknown[]> {
      if (arguments.length > 3)
        inputError(
          "arguments",
          "unsupportedArguments",
          "path, filter and options",
          actualKind(arguments[3]),
          undefined,
          "distinct",
        )
      if (typeof path !== "string")
        inputError(
          "path",
          "typeMismatch",
          "scalar field path",
          actualKind(path),
          undefined,
          "distinct",
        )
      const resolved = resolveFilterPath(
        fields,
        path,
        "distinct",
        path,
        "string",
        "unsupportedDistinctPath",
      )
      if (resolved.field.kind === "object" || resolved.field.kind === "array")
        inputError(
          path,
          "unsupportedDistinctPath",
          "scalar field path",
          resolved.field.kind,
          resolved.storedPath === path ? undefined : resolved.storedPath,
          "distinct",
        )
      const { session, mappedFilter } = prepareFilteredRead(fields, filter, options, "distinct")
      const values = await native.distinct(resolved.storedPath, mappedFilter, {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      if (!Array.isArray(values))
        throw new MongoShapeValidationError({
          operation: "distinct",
          phase: "result",
          path,
          reason: "typeMismatch",
          expected: "array of scalar values",
          actual: actualKind(values),
          ...(resolved.storedPath === path ? {} : { storedPath: resolved.storedPath }),
        })
      const items = arrayItems(values, "distinct", "result", path, resolved.storedPath)
      for (const [rowIndex, value] of items.entries()) {
        try {
          if (
            !(value === null && resolved.field.isNullable) &&
            !matchesField(resolved.field.kind, value, resolved.field.choices)
          ) {
            throw typeMismatch(
              "distinct",
              "result",
              path,
              resolved.storedPath,
              resolved.field.kind,
              actualKind(value),
            )
          }
        } catch (error) {
          if (error instanceof MongoShapeValidationError && error.phase === "result") {
            Object.assign(error, { rowIndex })
          }
          throw error
        }
      }
      return items
    },
    find(filter?: Filter<S>, options?: FindOptions<S>): FindQuery<S> {
      if (arguments.length > 2) {
        inputError(
          "arguments",
          "unsupportedArguments",
          "filter and options",
          actualKind(arguments[2]),
          undefined,
          "find",
        )
      }
      const providedFilter: unknown = arguments.length === 0 ? {} : filter
      if (!plainRecord(providedFilter))
        return inputError(
          "filter",
          "invalidFilter",
          "plain object",
          actualKind(providedFilter),
          undefined,
          "find",
        )
      const { driverOptions, selectedFields } = validateReadOptions(options, fields, "find")
      const mappedFilter = mapFilter(fields, providedFilter, "find", true)
      const makeCursor = (): FindCursor =>
        native.find(mappedFilter, {
          ...driverOptions,
          ...bsonReadOptions,
        })

      const validatedRows = async function* (): AsyncIterableIterator<DocumentOf<S>> {
        const cursor = makeCursor()
        let rowIndex = 0
        let failed = false
        try {
          while (true) {
            const raw = await cursor.next()
            if (raw === null) return
            let row: DocumentOf<S>
            try {
              row = validateStoredDocument(selectedFields, raw, "find", "result") as DocumentOf<S>
            } catch (error) {
              if (error instanceof MongoShapeValidationError && error.phase === "result") {
                Object.assign(error, { rowIndex })
              }
              throw error
            }
            rowIndex++
            yield row
          }
        } catch (error) {
          failed = true
          throw error
        } finally {
          try {
            await cursor.close()
          } catch (closeError) {
            // oxlint-disable-next-line no-unsafe-finally -- Surface close errors only when there is no earlier error.
            if (!failed) throw closeError
          }
        }
      }

      return {
        async toArray(): Promise<DocumentOf<S>[]> {
          const rows: DocumentOf<S>[] = []
          for await (const row of validatedRows()) rows.push(row)
          return rows
        },
        [Symbol.asyncIterator]: validatedRows,
      }
    },
  } as unknown as Bound<S>
}
