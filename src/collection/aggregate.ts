import type { ClientSession, Collection as DriverCollection, Document } from "mongodb"
import {
  Field,
  type DocumentOf,
  type FieldDefinition,
  type FieldKind,
  type FieldShape,
  type FieldValueOf,
  type RootKey,
} from "../field-model.js"
import type {
  CompareDigits,
  CompareLength,
  InvalidExactAlternative,
  KeysOfUnion,
} from "./constraints.js"
import { bsonReadOptions, validateStoredDocument } from "./document.js"
import { resolveFieldPath } from "./field-path.js"
import { mapFilter, type ExactFilter, type FieldFilterValue, type Filter } from "./filter.js"
import { mapProjection } from "./projection.js"
import { mapSort, type SortWidthValid } from "./read-options.js"
import { validatedCursorRows } from "./cursor.js"
import {
  actualKind,
  inputError,
  plainRecord,
  ownDataSnapshot,
  readOptionValues,
  validateSessionOptions,
} from "./validation.js"

declare const invalidSortArgument: unique symbol
declare const facetFields: unique symbol

// Resolve each object choice separately so a missing parent only affects its own leaf.
// An undeclared path returns undefined instead of disappearing from a union as never.
type PipelineField<
  S extends FieldShape,
  P extends string,
  Missing extends boolean = false,
> = S extends unknown
  ? P extends `${infer H}.${infer T}`
    ? H extends keyof S
      ? ChildField<S[H], T, Missing>
      : undefined
    : P extends keyof S
      ? Missing extends true
        ? ReturnType<S[P]["optional"]>
        : S[P]
      : undefined
  : never
type ChildField<F extends FieldDefinition, P extends string, Missing extends boolean> = F extends {
  readonly kind: "object"
}
  ? PipelineField<
      NonNullable<F["children"]>,
      P,
      true extends Missing | F["isOptional"] | F["isNullable"] ? true : false
    >
  : undefined
type ScalarPathEveryBranch<S extends FieldShape> = {
  [P in PipelinePath<S>]: PipelineField<S, P> extends {
    readonly kind: Exclude<FieldKind, "object" | "array">
  }
    ? P
    : never
}[PipelinePath<S>]
type Ref<S extends FieldShape> = `$${ScalarPathEveryBranch<S>}`
type GroupKeyPath<S extends FieldShape> = {
  [P in ScalarPathEveryBranch<S>]: ExtremaPathNullable<S, P> extends false ? P : never
}[ScalarPathEveryBranch<S>]
type GroupKeyReference<S extends FieldShape> = `$${Extract<GroupKeyPath<S>, string>}`
type SortArgument<S extends FieldShape> = {
  readonly [P in ScalarPathEveryBranch<S>]?: 1 | -1
}
type RequiredSortKeys<A> = A extends object
  ? {
      [K in keyof A]-?: {} extends Pick<A, K> ? never : K
    }[keyof A]
  : never
type SortAlternativeValid<S extends FieldShape, A> = A extends object
  ? [RequiredSortKeys<A>] extends [never]
    ? false
    : SortWidthValid<A> extends false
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
  [P in ScalarPathEveryBranch<S>]: PipelineField<S, P> extends
    | { readonly kind: "number" }
    | { readonly kind: "decimal128"; readonly isOptional: false; readonly isNullable: false }
    ? P
    : never
}[ScalarPathEveryBranch<S>]
type SumReference<S extends FieldShape> = `$${Extract<SumPath<S>, string>}`
type AveragePath<S extends FieldShape> = {
  [P in ScalarPathEveryBranch<S>]: [PipelineField<S, P>] extends [
    { readonly kind: "number" } | { readonly kind: "decimal128" },
  ]
    ? P
    : never
}[ScalarPathEveryBranch<S>]
type AverageReference<S extends FieldShape> = `$${Extract<AveragePath<S>, string>}`
type ExtremaPath<S extends FieldShape> = {
  [P in ScalarPathEveryBranch<S>]: [PipelineField<S, P>] extends [
    { readonly kind: "number" } | { readonly kind: "decimal128" } | { readonly kind: "date" },
  ]
    ? P
    : never
}[ScalarPathEveryBranch<S>]
type ExtremaReference<S extends FieldShape> = `$${Extract<ExtremaPath<S>, string>}`
type ExtremaPathNullable<
  S extends FieldShape,
  P extends string,
  Inherited extends boolean = false,
> = S extends unknown
  ? P extends `${infer H}.${infer T}`
    ? H extends keyof S
      ? S[H] extends { readonly kind: "object"; readonly children?: infer C }
        ? C extends FieldShape
          ? ExtremaPathNullable<
              C,
              T,
              true extends Inherited | S[H]["isNullable"] | S[H]["isOptional"] ? true : false
            >
          : false
        : false
      : false
    : P extends keyof S
      ? true extends Inherited | S[P]["isNullable"] | S[P]["isOptional"]
        ? true
        : false
      : false
  : never
type GroupArgument<S extends FieldShape> =
  | {
      readonly _id: Ref<S> | null
    }
  | {
      readonly _id: Readonly<Record<string, GroupKeyReference<S>>>
    }
type GroupKeyField<S extends FieldShape, A> = A extends { readonly _id: infer Key }
  ? GroupKeyFieldValue<S, Key>
  : never
type GroupKeyFieldValue<S extends FieldShape, Key> = Key extends null
  ? Field<"oneOf", undefined, null, false, true>
  : Key extends `$${infer P}`
    ? GroupKeySource<PipelineField<S, P>>
    : Key extends object
      ? Field<
          "object",
          undefined,
          DocumentOf<GroupKeyObjectValue<S, Key>>,
          false,
          false,
          false,
          GroupKeyObjectValue<S, Key>
        >
      : never
type GroupKeyObjectValue<S extends FieldShape, Key> = {
  [K in PresentKeys<Key> & string]: Key[K] extends `$${infer P}`
    ? GroupKeySource<PipelineField<S, P>>
    : never
}
type GroupKeySource<F> = F extends FieldDefinition
  ? Field<
      F["kind"],
      undefined,
      FieldValueOf<F>,
      false,
      true extends F["isOptional"] | F["isNullable"] ? true : false
    >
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
  [P in PipelinePath<S>]: PipelineField<S, P> extends FieldDefinition ? P : never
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
type ProjectionArg<S extends FieldShape, A> = false extends (
  S extends unknown ? ProjectionAlternativeValid<S, A> : never
)
  ? never
  : unknown
type ProjectionAlternativeValid<S extends FieldShape, A> = A extends object
  ? string extends keyof A
    ? false
    : OptionalProjectKeys<A> extends never
      ? keyof ActiveProjection<A> extends never
        ? false
        : A extends ProjectionArgBranch<S, ActiveProjection<A>>
          ? true
          : false
      : false
  : false
// An inferred alternative can have optional never keys from another branch.
// Required preserves the distinction between those placeholders and explicit undefined.
type PresentKeys<A> = {
  [K in keyof A]-?: {} extends Pick<A, K> ? (Required<A>[K] extends never ? never : K) : K
}[keyof A]
type ActiveProjection<A> = Pick<A, PresentKeys<A>>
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
  [K in PresentKeys<A>]: {} extends Pick<A, K> ? K : never
}[PresentKeys<A>]
type ProjectOverlapKeys<A> = {
  [K in keyof A & string]:
    | Extract<Exclude<keyof A & string, K>, `${K}.${string}`>
    | {
        [Other in Exclude<keyof A & string, K>]: K extends `${Other}.${string}` ? Other : never
      }[Exclude<keyof A & string, K>]
}[keyof A & string]
type ProjectHasMixedModes<S extends FieldShape, A> =
  Extract<A[Exclude<keyof A, RootKey<S>>], 0> extends never
    ? false
    : Extract<A[Exclude<keyof A, RootKey<S>>], 1 | PipelineRef<S>> extends never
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
  ]: NestedProjectField<S[K], NestedProjection<A, K>, HasInclusion<S, A, Root>>
}
type NestedProjectField<F, A, Include extends boolean> =
  F extends Field<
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
          AggregateRow<PipelineProjectShape<Children, A, false>>,
          Include extends true ? true : Optional,
          Include extends true ? false : Nullable,
          false,
          PipelineProjectShape<Children, A, false>
        >
      : never
    : never
type RootIdKeys<S extends FieldShape, Root extends boolean> = Root extends true ? RootKey<S> : never
type HasInclusion<S extends FieldShape, A, Root extends boolean = true> = 0 extends A[Exclude<
  keyof A,
  RootIdKeys<S, Root>
>]
  ? false
  : Extract<A[keyof A], 1 | PipelineRef<S>> extends never
    ? false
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
type AliasField<S extends FieldShape, V> = V extends `$${infer P}`
  ? CopiedField<PipelineField<S, P>>
  : never
type CopiedField<F> =
  F extends Field<
    infer K,
    string | undefined,
    infer V,
    infer Optional,
    infer Nullable,
    boolean,
    infer Children,
    infer Element
  >
    ? Field<K, undefined, V, Optional, Nullable, false, Children, Element>
    : never
type ProjectedTop<S extends FieldShape, A, Root extends boolean = true> =
  HasInclusion<S, A, Root> extends true
    ? Omit<
        Pick<S, Extract<RetainedProjectKeys<S, A, Root>, keyof S>>,
        keyof NestedProjectFields<S, A, Root>
      >
    : Omit<S, RootExcluded<S, A> | keyof NestedProjectFields<S, A, Root>>
// Complete specifications stay correlated. Independent choices stay inside each field.
type PipelineProjectFields<S extends FieldShape, A, Root extends boolean> = Simplify<
  ProjectedTop<S, A, Root> &
    NestedProjectFields<S, A, Root> & { [K in AliasKeys<S, A>]: AliasField<S, A[K]> }
>
type PipelineProjectShape<S extends FieldShape, A, Root extends boolean = true> = A extends unknown
  ? S extends unknown
    ? PipelineProjectFields<S, ActiveProjection<A>, Root>
    : never
  : never
type SumField<F> = F extends { readonly kind: "decimal128" }
  ? Field<"decimal128", undefined>
  : Field<"number", undefined>
type ExtremaField<F, Nullable extends boolean> = F extends FieldDefinition
  ? Field<F["kind"], undefined, FieldValueOf<F>, false, Nullable>
  : never
type AverageField<F, S extends FieldShape, R> = R extends `$${infer P}`
  ? F extends FieldDefinition
    ? Field<F["kind"], undefined, FieldValueOf<F>, false, ExtremaPathNullable<S, P>>
    : never
  : never
type AccumulatorField<S extends FieldShape, E> = E extends { readonly $count: Record<never, never> }
  ? Field<"number", undefined>
  : E extends { readonly $avg: AverageReference<S> }
    ? AverageField<
        PipelineField<S, Extract<E["$avg"], string> extends `$${infer P}` ? P : never>,
        S,
        E["$avg"]
      >
    : E extends { readonly $sum: `$${infer P}` }
      ? SumField<PipelineField<S, P>>
      : E extends { readonly $min: `$${infer P}` } | { readonly $max: `$${infer P}` }
        ? ExtremaField<PipelineField<S, P>, ExtremaPathNullable<S, P>>
        : never
type GroupAccumulatorKeys<A> = Exclude<PresentKeys<A>, "_id">
type ValidGroupAlias<K> = K extends string
  ? K extends "" | `$${string}` | `${string}.${string}` | `${string}\0${string}`
    ? false
    : true
  : false
type GroupShape<S extends FieldShape, A> = S extends unknown
  ? A extends GroupArgument<S>
    ? Simplify<
        { _id: GroupKeyField<S, A> } & {
          [K in GroupAccumulatorKeys<A>]: AccumulatorField<S, A[K]>
        }
      >
    : never
  : never
type AccumulatorValid<S extends FieldShape, E> = [E] extends [never]
  ? false
  : E extends { readonly $avg: AverageReference<S> }
    ? PresentKeys<E> extends "$avg"
      ? [E["$avg"]] extends [never]
        ? false
        : true
      : false
    : E extends { readonly $sum: SumReference<S> }
      ? PresentKeys<E> extends "$sum"
        ? [E["$sum"]] extends [never]
          ? false
          : true
        : false
      : E extends { readonly $min: ExtremaReference<S> }
        ? PresentKeys<E> extends "$min"
          ? [E["$min"]] extends [never]
            ? false
            : true
          : false
        : E extends { readonly $max: ExtremaReference<S> }
          ? PresentKeys<E> extends "$max"
            ? [E["$max"]] extends [never]
              ? false
              : true
            : false
          : E extends { readonly $count: infer C extends object }
            ? PresentKeys<E> extends "$count"
              ? [C] extends [never]
                ? false
                : KeysOfUnion<C> extends never
                  ? true
                  : false
              : false
            : false

type AggregateValue<F> = FieldValueOf<F> | (F extends { readonly isNullable: true } ? null : never)
type AggregateRow<S extends FieldShape> = S extends unknown
  ? Simplify<
      {
        -readonly [K in keyof S as true extends S[K]["isOptional"] ? never : K]: AggregateValue<
          S[K]
        >
      } & {
        -readonly [K in keyof S as true extends S[K]["isOptional"] ? K : never]?: AggregateValue<
          S[K]
        >
      }
    >
  : never

type LookupKind<F> = F extends { readonly kind: "string" | "objectId" }
  ? F extends { readonly isNullable: false; readonly isOptional: false }
    ? F["kind"]
    : never
  : never
type LookupFieldAtPath<S extends FieldShape, P extends string> = P extends `${infer H}.${infer T}`
  ? H extends keyof S
    ? S[H] extends {
        readonly kind: "object"
        readonly isNullable: false
        readonly isOptional: false
        readonly children?: infer C
      }
      ? C extends FieldShape
        ? LookupFieldAtPath<C, T>
        : never
      : never
    : never
  : P extends keyof S
    ? S[P] extends { readonly isNullable: false; readonly isOptional: false }
      ? S[P]
      : never
    : never
type LookupPath<S extends FieldShape> = {
  [P in PipelinePath<S>]: LookupKind<LookupFieldAtPath<S, P>> extends never ? never : P
}[PipelinePath<S>]
type LookupPairs<S extends FieldShape, F extends FieldShape> = {
  [Local in LookupPath<S>]: {
    [Foreign in LookupPath<F>]: LookupKind<LookupFieldAtPath<S, Local>> extends LookupKind<
      LookupFieldAtPath<F, Foreign>
    >
      ? LookupKind<LookupFieldAtPath<F, Foreign>> extends LookupKind<LookupFieldAtPath<S, Local>>
        ? { readonly localField: Local; readonly foreignField: Foreign }
        : never
      : never
  }[LookupPath<F>]
}[LookupPath<S>]
type LookupSpecFor<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  From extends keyof Registry & string,
> =
  LookupPairs<S, Registry[From]> extends infer Pair
    ? Pair extends {
        readonly localField: infer Local extends string
        readonly foreignField: infer Foreign extends string
      }
      ? {
          readonly from: From
          readonly localField: Local
          readonly foreignField: Foreign
          readonly as: string
        }
      : never
    : never
type LookupSpec<S extends FieldShape, Registry extends Record<string, FieldShape>> = {
  [From in keyof Registry & string]: LookupSpecFor<S, Registry, From>
}[keyof Registry & string]
type LookupStoredAlias<S extends FieldShape, A extends string> = true extends {
  [K in keyof S & string]: S[K] extends { readonly storedName: A } ? true : never
}[keyof S & string]
  ? true
  : false
type LookupAliasFree<S extends FieldShape, A extends string> = A extends keyof S
  ? false
  : LookupStoredAlias<S, A> extends true
    ? false
    : true
type LookupOutputField<Registry extends Record<string, FieldShape>, A> = A extends {
  readonly from: infer F extends keyof Registry
  readonly as: string
}
  ? Field<
      "array",
      undefined,
      DocumentOf<Registry[F]>[],
      false,
      false,
      false,
      undefined,
      Field<"object", undefined, DocumentOf<Registry[F]>, false, false, false, Registry[F]>
    >
  : never
type LookupShape<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  A,
> = A extends unknown
  ? A extends { readonly as: infer Alias extends string }
    ? Simplify<S & { [K in Alias]: LookupOutputField<Registry, A> }>
    : never
  : never
type LookupSpecValid<S extends FieldShape, Registry extends Record<string, FieldShape>, A> =
  A extends LookupSpec<S, Registry>
    ? [InvalidExactAlternative<A, LookupSpec<S, Registry>>] extends [never]
      ? A extends { readonly as: infer Alias extends string }
        ? Alias extends "" | "_id" | `${string}.${string}` | `$${string}` | `${string}\0${string}`
          ? false
          : string extends Alias
            ? false
            : LookupAliasFree<S, Alias>
        : false
      : false
    : false
type LookupValid<
  S extends FieldShape,
  Registry extends Record<string, FieldShape>,
  A,
> = false extends (A extends unknown ? LookupSpecValid<S, Registry, A> : never) ? never : unknown

type UnwindablePath<S extends FieldShape> = {
  [K in keyof S & string]: [S[K]] extends [
    Field<"array", string | undefined, unknown, boolean, boolean, boolean, undefined, infer E>,
  ]
    ? E extends FieldDefinition
      ? E["kind"] extends "array"
        ? never
        : K
      : never
    : never
}[keyof S & string]
type UnwindReference<S extends FieldShape> = `$${UnwindablePath<S>}`
type UnwindOptions = { readonly preserveNullAndEmptyArrays?: boolean }
type ExactUnwindOptions<O> = O extends UnwindOptions
  ? [Exclude<keyof O, keyof UnwindOptions>] extends [never]
    ? unknown
    : never
  : never
type UnwindPreserve<O> = O extends { readonly preserveNullAndEmptyArrays: infer P }
  ? boolean extends P
    ? true
    : P extends true
      ? true
      : false
  : false
type UnwoundField<F, Preserve extends boolean> =
  F extends Field<
    "array",
    infer Stored,
    unknown,
    boolean,
    infer ContainerNullable extends boolean,
    boolean,
    undefined,
    infer E
  >
    ? E extends FieldDefinition
      ? Field<
          E["kind"],
          Stored,
          FieldValueOf<E>,
          Preserve,
          E["isNullable"] extends true ? true : ContainerNullable extends true ? Preserve : false,
          false,
          E["children"],
          E["element"]
        >
      : never
    : never
type UnwoundShape<
  S extends FieldShape,
  Ref extends string,
  Preserve extends boolean = false,
> = Ref extends `$${infer K}`
  ? K extends keyof S
    ? Simplify<Omit<S, K> & { [P in K]: UnwoundField<S[K], Preserve> }>
    : never
  : never

interface AggregateStageBuilder<S extends FieldShape> {
  facet<const B extends FacetBranches<S>>(
    branches: B & NoInfer<ValidFacetBranches<B>>,
  ): AggregateStageBuilder<FacetShape<B>>
  match<const F>(
    filter: F &
      Filter<S> &
      NoInfer<ExactFilter<F, Filter<S>>> &
      NoInfer<Record<InvalidFilterKeys<S, F>, never>>,
  ): AggregateStageBuilder<S>
  group<const A>(
    specification: A & NoInfer<GroupEveryBranch<S, A>>,
  ): AggregateStageBuilder<GroupShape<S, A>>
  sort<const A extends SortArgument<S>>(
    specification: A &
      SortArgument<S> &
      NoInfer<
        ValidSortArgument<S, A> extends never ? { readonly [invalidSortArgument]: never } : unknown
      >,
  ): AggregateStageBuilder<S>
  skip<const N extends number>(
    count: N & (PageCountValid<N> extends true ? unknown : never),
  ): AggregateStageBuilder<S>
  limit<const N extends number>(
    count: N & (PageCountValid<N, true> extends true ? unknown : never),
  ): AggregateStageBuilder<S>
  project<const A>(
    specification: A & NoInfer<ProjectionArg<S, A>>,
  ): AggregateStageBuilder<PipelineProjectShape<S, A>>
  unwind<const R extends UnwindReference<S>>(
    path: R & (string extends R ? never : unknown),
  ): AggregateStageBuilder<UnwoundShape<S, R>>
  unwind<const R extends UnwindReference<S>, const O extends UnwindOptions>(
    path: R & (string extends R ? never : unknown),
    options: O & NoInfer<ExactUnwindOptions<O>>,
  ): AggregateStageBuilder<UnwoundShape<S, R, UnwindPreserve<O>>>
  lookup(specification: Record<string, unknown>): AggregateStageBuilder<FieldShape>
}

export interface FacetStageBuilder<
  S extends FieldShape,
  Registry extends Record<string, FieldShape> = Record<string, FieldShape>,
> {
  readonly [facetFields]: S
  match<const F>(
    filter: F &
      Filter<S> &
      NoInfer<ExactFilter<F, Filter<S>>> &
      NoInfer<Record<InvalidFilterKeys<S, F>, never>>,
  ): FacetStageBuilder<S, Registry>
  group<const A>(
    specification: A & NoInfer<GroupEveryBranch<S, A>>,
  ): FacetStageBuilder<GroupShape<S, A>, Registry>
  sort<const A extends SortArgument<S>>(
    specification: A &
      SortArgument<S> &
      NoInfer<
        ValidSortArgument<S, A> extends never ? { readonly [invalidSortArgument]: never } : unknown
      >,
  ): FacetStageBuilder<S, Registry>
  skip<const N extends number>(
    count: N & (PageCountValid<N> extends true ? unknown : never),
  ): FacetStageBuilder<S, Registry>
  limit<const N extends number>(
    count: N & (PageCountValid<N, true> extends true ? unknown : never),
  ): FacetStageBuilder<S, Registry>
  project<const A>(
    specification: A & NoInfer<ProjectionArg<S, A>>,
  ): FacetStageBuilder<PipelineProjectShape<S, A>, Registry>
  unwind<const R extends UnwindReference<S>>(
    path: R & (string extends R ? never : unknown),
  ): FacetStageBuilder<UnwoundShape<S, R>, Registry>
  unwind<const R extends UnwindReference<S>, const O extends UnwindOptions>(
    path: R & (string extends R ? never : unknown),
    options: O & NoInfer<ExactUnwindOptions<O>>,
  ): FacetStageBuilder<UnwoundShape<S, R, UnwindPreserve<O>>, Registry>
  lookup<const A>(
    specification: A & LookupSpec<S, Registry> & NoInfer<LookupValid<S, Registry, A>>,
  ): FacetStageBuilder<LookupShape<S, Registry, A>, Registry>
}

type FacetCallback<S extends FieldShape, Registry extends Record<string, FieldShape>> = (
  branch: FacetStageBuilder<S, Registry>,
) => unknown
type FacetBranches<
  S extends FieldShape,
  Registry extends Record<string, FieldShape> = Record<string, FieldShape>,
> = Record<string, FacetCallback<S, Registry>>
type FacetBranchShape<C> = C extends (...args: infer _A) => FacetStageBuilder<infer F> ? F : never
type FacetBranchRow<F extends FieldShape> = F extends unknown ? DocumentOf<F> : never
type FacetArrayField<F extends FieldShape> = Field<
  "array",
  undefined,
  FacetBranchRow<F>[],
  false,
  false,
  false,
  undefined,
  Field<"object", undefined, FacetBranchRow<F>, false, false, false, F>
>
type FacetShape<B> = {
  [K in keyof B]: B[K] extends (...args: never[]) => unknown
    ? FacetArrayField<FacetBranchShape<B[K]>>
    : never
}
type ValidFacetBranches<B> = keyof B extends never
  ? never
  : {
      [K in keyof B]: K extends string
        ? K extends "" | "_id" | `$${string}` | `${string}.${string}` | `${string}\0${string}`
          ? never
          : B[K] extends (...args: never[]) => unknown
            ? B[K]
            : never
        : never
    }

export interface AggregateQuery<
  S extends FieldShape,
  Registry extends Record<string, FieldShape> = Record<string, FieldShape>,
> extends AsyncIterable<AggregateRow<S>> {
  toArray(): Promise<AggregateRow<S>[]>
  facet<const B extends FacetBranches<S, Registry>>(
    branches: B & NoInfer<ValidFacetBranches<B>>,
  ): AggregateQuery<FacetShape<B>, Registry>
  match<const F>(
    filter: F &
      Filter<S> &
      NoInfer<ExactFilter<F, Filter<S>>> &
      NoInfer<Record<InvalidFilterKeys<S, F>, never>>,
  ): AggregateQuery<S, Registry>
  group<const A>(
    specification: A & NoInfer<GroupEveryBranch<S, A>>,
  ): AggregateQuery<GroupShape<S, A>, Registry>
  sort<const A extends SortArgument<S>>(
    specification: A &
      SortArgument<S> &
      NoInfer<
        ValidSortArgument<S, A> extends never ? { readonly [invalidSortArgument]: never } : unknown
      >,
  ): AggregateQuery<S, Registry>
  skip<const N extends number>(
    count: N & (PageCountValid<N> extends true ? unknown : never),
  ): AggregateQuery<S, Registry>
  limit<const N extends number>(
    count: N & (PageCountValid<N, true> extends true ? unknown : never),
  ): AggregateQuery<S, Registry>
  project<const A>(
    specification: A & NoInfer<ProjectionArg<S, A>>,
  ): AggregateQuery<PipelineProjectShape<S, A>, Registry>
  unwind<const R extends UnwindReference<S>>(
    path: R & (string extends R ? never : unknown),
  ): AggregateQuery<UnwoundShape<S, R>, Registry>
  unwind<const R extends UnwindReference<S>, const O extends UnwindOptions>(
    path: R & (string extends R ? never : unknown),
    options: O & NoInfer<ExactUnwindOptions<O>>,
  ): AggregateQuery<UnwoundShape<S, R, UnwindPreserve<O>>, Registry>
  lookup<const A>(
    specification: A & LookupSpec<S, Registry> & NoInfer<LookupValid<S, Registry, A>>,
  ): AggregateQuery<LookupShape<S, Registry, A>, Registry>
}
type FieldConditionValid<F, V> = F extends FieldDefinition
  ? [V] extends [FieldFilterValue<F>]
    ? true
    : false
  : false
// Keep the diagnostic on the supplied key and leave empty filters contextually typed.
type InvalidFilterKeys<S extends FieldShape, F> = F extends object
  ? {
      [K in keyof F & string]: K extends "$and" | "$or"
        ? NonNullable<F[K]> extends readonly (infer Branch)[]
          ? InvalidFilterKeys<S, Branch> extends never
            ? never
            : K
          : K
        : false extends FieldConditionValid<PipelineField<S, K>, Exclude<F[K], undefined>>
          ? K
          : never
    }[keyof F & string]
  : never
type GroupBranchValid<S extends FieldShape, A> =
  A extends GroupArgument<S>
    ? GroupKeyArgumentValid<S, A> extends true
      ? {
          [K in GroupAccumulatorKeys<A>]: ValidGroupAlias<K> extends true
            ? AccumulatorValid<S, A[K]>
            : false
        }[GroupAccumulatorKeys<A>]
      : false
    : false
type GroupKeyArgumentValid<S extends FieldShape, A> = A extends { readonly _id: infer Key }
  ? Key extends object
    ? PresentKeys<Key> extends never
      ? false
      : string extends keyof Key
        ? false
        : "_id" extends PresentKeys<Key>
          ? false
          : false extends {
                [K in PresentKeys<Key>]: Key[K] extends GroupKeyReference<S> ? true : false
              }[PresentKeys<Key>]
            ? false
            : true
    : true
  : false
type GroupEveryBranch<S extends FieldShape, A> = false extends (
  S extends unknown ? GroupBranchValid<S, A> : never
)
  ? never
  : unknown

type DriverAggregate = Pick<DriverCollection, "aggregate">
type Stage = Record<string, unknown>

interface BuilderState {
  readonly origin: object
  readonly fields: FieldShape
  readonly stages: readonly Stage[]
}

const builderStates = new WeakMap<object, BuilderState>()

function defineOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

function createStageBuilder(
  fields: FieldShape,
  stages: readonly Stage[],
  origin: object,
  registry: Readonly<Record<string, { readonly name: string; readonly fields: FieldShape }>> = {},
): AggregateStageBuilder<FieldShape> {
  const append = (stage: Stage, nextFields = fields): AggregateStageBuilder<FieldShape> =>
    createStageBuilder(nextFields, [...stages, stage], origin, registry)
  const builder = {
    facet(branches: Record<string, unknown>) {
      if (arguments.length > 1)
        inputError(
          "arguments",
          "unsupportedArguments",
          "one branch record",
          "extra arguments",
          undefined,
          "aggregate",
        )
      if (!plainRecord(branches))
        inputError(
          "facet",
          "invalidFacet",
          "nonempty plain object",
          actualKind(branches),
          undefined,
          "aggregate",
        )
      const callbacks = ownDataSnapshot(branches, "aggregate", "facet", "input")
      for (const name of Object.keys(callbacks)) {
        if (!Object.getOwnPropertyDescriptor(branches, name)?.enumerable)
          inputError(
            `facet.${name}`,
            "invalidFacet",
            "enumerable branch callback",
            "hidden property",
            name,
            "aggregate",
          )
      }
      const names = Object.keys(callbacks)
      if (names.length === 0)
        inputError(
          "facet",
          "invalidFacet",
          "nonempty branch record",
          "empty record",
          undefined,
          "aggregate",
        )
      const mapped: Record<string, Stage[]> = {}
      const output: Record<string, FieldShape[string]> = {}
      for (const name of names) {
        if (
          !name ||
          name === "_id" ||
          name.startsWith("$") ||
          name.includes(".") ||
          name.includes("\0")
        )
          inputError(
            `facet.${name}`,
            "invalidAlias",
            "nonempty output alias",
            "invalid alias",
            name,
            "aggregate",
          )
        const callback = callbacks[name]
        if (typeof callback !== "function")
          inputError(
            `facet.${name}`,
            "invalidFacet",
            "synchronous branch callback",
            actualKind(callback),
            name,
            "aggregate",
          )
        const state = createFacetBranch(
          fields,
          callback as (branch: FacetStageBuilder<FieldShape>) => unknown,
          registry,
        )
        defineOwn(mapped, name, [...state.stages])
        const element = new Field("object", undefined, undefined, state.fields)
        defineOwn(output, name, new Field("array", undefined, undefined, undefined, element))
      }
      return append({ $facet: mapped }, Object.freeze(output))
    },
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
          "scalar field reference, named scalar components or null",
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
      } else if (plainRecord(key)) {
        const components = ownDataSnapshot(key, "aggregate", "group._id")
        if (Reflect.ownKeys(components).length === 0)
          inputError(
            "group._id",
            "invalidGroupKey",
            "one or more named scalar references",
            "empty object",
            undefined,
            "aggregate",
          )
        const mappedComponents: Record<string, unknown> = {}
        const componentFields: Record<string, FieldShape[string]> = {}
        for (const [name, reference] of Object.entries(components)) {
          if (
            !name ||
            name === "_id" ||
            name.includes(".") ||
            name.startsWith("$") ||
            name.includes("\0")
          )
            inputError(
              `group._id.${name}`,
              "invalidGroupKey",
              "non-reserved named scalar component",
              "invalid component name",
              name,
              "aggregate",
            )
          if (typeof reference !== "string" || !reference.startsWith("$"))
            return inputError(
              `group._id.${name}`,
              "invalidGroupKey",
              "required non-nullable scalar field reference",
              actualKind(reference),
              undefined,
              "aggregate",
            )
          const resolved = resolveFieldPath(
            fields,
            reference.slice(1),
            "aggregate",
            `group._id.${name}`,
            "string",
            "unsupportedGroupKey",
          )
          if (
            resolved.field.kind === "object" ||
            resolved.field.kind === "array" ||
            resolved.field.isNullable ||
            resolved.field.isOptional ||
            resolved.parents.some((parent) => parent.isNullable || parent.isOptional)
          )
            inputError(
              `group._id.${name}`,
              "unsupportedGroupKey",
              "required non-nullable scalar field path",
              resolved.field.kind === "object" || resolved.field.kind === "array"
                ? resolved.field.kind
                : "nullable or optional scalar path",
              resolved.storedPath,
              "aggregate",
            )
          defineOwn(mappedComponents, name, `$${resolved.storedPath}`)
          defineOwn(
            componentFields,
            name,
            new Field(resolved.field.kind, undefined, resolved.field.choices),
          )
        }
        mappedKey = mappedComponents
        keyField = new Field("object", undefined, undefined, Object.freeze(componentFields))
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
          "scalar field reference, named scalar components or null",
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
            "scalar field reference, named scalar components or null",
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
              "$min, $max, $avg, $sum or $count accumulator",
              actualKind(expression),
              undefined,
              "aggregate",
            )
        const accumulator = ownDataSnapshot(expressionRecord, "aggregate", `group.${name}`)
        if (Reflect.ownKeys(accumulator).length !== 1)
          inputError(
            `group.${name}`,
            "invalidAccumulator",
            "$min, $max, $avg, $sum or $count accumulator",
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
        } else if (Object.hasOwn(accumulator, "$avg")) {
          const reference = accumulator.$avg
          if (typeof reference !== "string" || !reference.startsWith("$"))
            return inputError(
              `group.${name}.$avg`,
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
            `group.${name}.$avg`,
            "string",
            "unsupportedAverage",
          )
          if (resolved.field.kind !== "number" && resolved.field.kind !== "decimal128")
            inputError(
              `group.${name}.$avg`,
              "unsupportedAverage",
              "number or Decimal128 field path",
              resolved.field.kind,
              resolved.storedPath,
              "aggregate",
            )
          defineOwn(mapped, name, { $avg: `$${resolved.storedPath}` })
          defineOwn(
            output,
            name,
            new Field(
              resolved.field.kind,
              undefined,
              undefined,
              undefined,
              undefined,
              false,
              resolved.field.isNullable ||
                resolved.field.isOptional ||
                resolved.parents.some((parent) => parent.isNullable || parent.isOptional),
            ),
          )
        } else if (Object.hasOwn(accumulator, "$min") || Object.hasOwn(accumulator, "$max")) {
          const operator = Object.hasOwn(accumulator, "$min") ? "$min" : "$max"
          const reference = accumulator[operator]
          if (typeof reference !== "string" || !reference.startsWith("$"))
            return inputError(
              `group.${name}.${operator}`,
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
            `group.${name}.${operator}`,
            "string",
            "unsupportedExtrema",
          )
          if (
            resolved.field.kind !== "number" &&
            resolved.field.kind !== "decimal128" &&
            resolved.field.kind !== "date"
          )
            inputError(
              `group.${name}.${operator}`,
              "unsupportedExtrema",
              "number, Decimal128 or Date field path",
              resolved.field.kind,
              resolved.storedPath,
              "aggregate",
            )
          defineOwn(mapped, name, { [operator]: `$${resolved.storedPath}` })
          const nullable =
            resolved.field.isNullable ||
            resolved.field.isOptional ||
            resolved.parents.some((parent) => parent.isNullable || parent.isOptional)
          defineOwn(
            output,
            name,
            new Field(
              resolved.field.kind,
              undefined,
              undefined,
              undefined,
              undefined,
              false,
              nullable,
            ),
          )
        } else
          inputError(
            `group.${name}`,
            "invalidAccumulator",
            "$min, $max, $avg, $sum or $count",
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

      if (Object.hasOwn(selected, "_id") && idKey !== "_id" && !Object.hasOwn(fields, "_id")) {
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
      for (const [name, flag] of Object.entries(selected)) defineOwn(effectiveSelection, name, flag)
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
    unwind(path: string, options?: unknown) {
      if (arguments.length > 2)
        inputError(
          "arguments",
          "unsupportedArguments",
          "one array field reference and optional options",
          "extra arguments",
          undefined,
          "aggregate",
        )
      const optionValues = readOptionValues(options, "aggregate", ["preserveNullAndEmptyArrays"])
      const preserve = optionValues?.preserveNullAndEmptyArrays
      if (
        optionValues &&
        Object.hasOwn(optionValues, "preserveNullAndEmptyArrays") &&
        typeof preserve !== "boolean"
      )
        inputError(
          "preserveNullAndEmptyArrays",
          "invalidOption",
          "boolean",
          actualKind(preserve),
          undefined,
          "aggregate",
        )
      if (typeof path !== "string" || !path.startsWith("$") || path.length < 2)
        inputError(
          "unwind",
          "invalidUnwind",
          "top-level array field reference",
          actualKind(path),
          undefined,
          "aggregate",
        )
      const applicationPath = path.slice(1)
      if (applicationPath.includes("."))
        inputError(
          "unwind",
          "invalidUnwind",
          "top-level array field reference",
          "nested field path",
          applicationPath,
          "aggregate",
        )
      const resolved = resolveFieldPath(
        fields,
        applicationPath,
        "aggregate",
        "unwind",
        "string",
        "invalidUnwind",
      )
      if (resolved.field.kind !== "array")
        return inputError(
          "unwind",
          "invalidUnwind",
          "array field",
          resolved.field.kind,
          resolved.storedPath,
          "aggregate",
        )
      const element = resolved.field.element
      if (!element)
        return inputError(
          "unwind",
          "invalidUnwind",
          "array field with an element definition",
          "missing element definition",
          resolved.storedPath,
          "aggregate",
        )
      if (element.kind === "array")
        return inputError(
          "unwind",
          "invalidUnwind",
          "array of scalar values or documents",
          "array of arrays",
          resolved.storedPath,
          "aggregate",
        )
      const output: Record<string, FieldShape[string]> = {}
      for (const [name, field] of Object.entries(fields)) {
        if (name !== applicationPath) {
          defineOwn(output, name, field)
          continue
        }
        defineOwn(
          output,
          name,
          new Field(
            element.kind,
            field.storedName,
            element.choices,
            element.children,
            element.element,
            preserve === true,
            element.isNullable || (preserve === true && field.isNullable),
          ),
        )
      }
      return append(
        preserve === true
          ? {
              $unwind: {
                path: `$${resolved.storedPath}`,
                preserveNullAndEmptyArrays: true,
              },
            }
          : { $unwind: `$${resolved.storedPath}` },
        Object.freeze(output),
      )
    },
    lookup(specification: Record<string, unknown>) {
      if (arguments.length !== 1 || !plainRecord(specification))
        inputError(
          "lookup",
          "invalidLookup",
          "one plain specification",
          actualKind(specification),
          undefined,
          "aggregate",
        )
      const snapshot = ownDataSnapshot(
        specification,
        "aggregate",
        "lookup",
        "input",
        undefined,
        fields,
      )
      const expected = ["from", "localField", "foreignField", "as"]
      const keys = Reflect.ownKeys(snapshot)
      if (keys.length !== expected.length || expected.some((key) => !Object.hasOwn(snapshot, key)))
        inputError(
          "lookup",
          "invalidLookup",
          "exactly from, localField, foreignField and as",
          "extra or missing option",
          undefined,
          "aggregate",
        )
      const { from, localField, foreignField, as: alias } = snapshot
      if (typeof from !== "string" || !Object.hasOwn(registry, from))
        inputError(
          "lookup.from",
          "unknownCollection",
          "schema key in originating binding",
          actualKind(from),
          undefined,
          "aggregate",
        )
      if (
        typeof localField !== "string" ||
        typeof foreignField !== "string" ||
        typeof alias !== "string"
      )
        inputError(
          "lookup",
          "invalidLookup",
          "string field names and alias",
          "invalid option kind",
          undefined,
          "aggregate",
        )
      const fromKey = from as string
      const localPath = localField as string
      const foreignPath = foreignField as string
      const outputAlias = alias as string
      if (
        !outputAlias ||
        outputAlias === "_id" ||
        outputAlias.includes(".") ||
        outputAlias.startsWith("$") ||
        outputAlias.includes("\0") ||
        Object.hasOwn(fields, outputAlias) ||
        Object.entries(fields).some(([key, field]) => (field.storedName ?? key) === outputAlias)
      )
        inputError(
          "lookup.as",
          "invalidOutputAlias",
          "fresh output alias",
          actualKind(alias),
          undefined,
          "aggregate",
        )
      const foreign = registry[fromKey]!
      const left = resolveFieldPath(
        fields,
        localPath,
        "aggregate",
        "lookup.localField",
        "string",
        "unsupportedLookup",
      )
      const right = resolveFieldPath(
        foreign.fields,
        foreignPath,
        "aggregate",
        "lookup.foreignField",
        "string",
        "unsupportedLookup",
      )
      const valid = (field: FieldShape[string], parents: FieldShape[string][]) =>
        (field.kind === "string" || field.kind === "objectId") &&
        !field.isOptional &&
        !field.isNullable &&
        parents.every((parent) => !parent.isOptional && !parent.isNullable)
      if (
        !valid(left.field, left.parents) ||
        !valid(right.field, right.parents) ||
        left.field.kind !== right.field.kind
      )
        inputError(
          "lookup",
          "unsupportedLookup",
          "matching required non-nullable string or ObjectId fields",
          "incompatible fields",
          right.storedPath,
          "aggregate",
        )
      const element = new Field("object", undefined, undefined, foreign.fields)
      const nextFields = {
        ...fields,
        [outputAlias]: new Field("array", undefined, undefined, undefined, element),
      }
      return append(
        {
          $lookup: {
            from: foreign.name,
            localField: left.storedPath,
            foreignField: right.storedPath,
            as: outputAlias,
          },
        },
        nextFields,
      )
    },
  } as unknown as AggregateStageBuilder<FieldShape>
  builderStates.set(builder, { origin, fields, stages })
  return builder
}

const facetStageMethods = new Set<PropertyKey>([
  "match",
  "group",
  "sort",
  "skip",
  "limit",
  "project",
  "lookup",
  "unwind",
])

function createFacetBranch<S extends FieldShape>(
  fields: S,
  callback: (branch: FacetStageBuilder<S>) => unknown,
  registry: Readonly<Record<string, { readonly name: string; readonly fields: FieldShape }>>,
): BuilderState {
  const origin = {}
  const initial = createStageBuilder(fields, Object.freeze([]), origin, registry)
  const restrict = (builder: AggregateStageBuilder<FieldShape>): FacetStageBuilder<FieldShape> => {
    const branch = new Proxy(builder, {
      get(target, key, receiver) {
        if (!facetStageMethods.has(key)) return undefined
        const method = Reflect.get(target, key, receiver)
        if (typeof method !== "function") return undefined
        return (...args: unknown[]) => restrict(Reflect.apply(method, target, args))
      },
    })
    const state = builderStates.get(builder)
    if (state) builderStates.set(branch, state)
    return branch as unknown as FacetStageBuilder<FieldShape>
  }
  const returned = callback(restrict(initial) as unknown as FacetStageBuilder<S>)
  const state =
    (typeof returned === "object" && returned !== null) || typeof returned === "function"
      ? builderStates.get(returned)
      : undefined
  if (!state || state.origin !== origin || state.stages.length === 0)
    throw new TypeError("Facet callback must return a staged descendant of its own branch")
  return state
}

export function createAggregate<S extends FieldShape, Registry extends Record<string, FieldShape>>(
  initial: S,
  native: DriverAggregate,
  options?: { readonly session?: ClientSession },
  registry: Readonly<{
    [K in keyof Registry]: { readonly name: string; readonly fields: Registry[K] }
  }> = {} as Readonly<{
    [K in keyof Registry]: { readonly name: string; readonly fields: Registry[K] }
  }>,
): AggregateQuery<S, Registry> {
  const session = validateSessionOptions(options, "aggregate")
  const origin = {}
  const executable = (
    builder: AggregateStageBuilder<FieldShape>,
  ): AggregateQuery<FieldShape, Registry> => {
    const state = builderStates.get(builder)!
    const consume = async function* (): AsyncIterableIterator<DocumentOf<FieldShape>> {
      const cursor = native.aggregate(state.stages as Document[], {
        ...(session ? { session } : {}),
        ...bsonReadOptions,
      })
      yield* validatedCursorRows(cursor, (raw) =>
        validateStoredDocument(state.fields, raw, "aggregate", "result"),
      )
    }
    const query = new Proxy(builder, {
      get(target, key, receiver) {
        if (key === "toArray")
          return async () => {
            const rows: DocumentOf<FieldShape>[] = []
            for await (const row of consume()) rows.push(row)
            return rows
          }
        if (key === Symbol.asyncIterator) return consume
        const method = Reflect.get(target, key, receiver)
        if (typeof method !== "function") return method
        return (...args: unknown[]) => executable(Reflect.apply(method, target, args))
      },
    })
    builderStates.set(query, state)
    return query as unknown as AggregateQuery<FieldShape, Registry>
  }
  return executable(createStageBuilder(initial, [], origin, registry)) as unknown as AggregateQuery<
    S,
    Registry
  >
}
