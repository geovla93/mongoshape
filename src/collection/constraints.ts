export type AtLeastOne<T, Keys extends keyof T = keyof T> = Keys extends keyof T
  ? Required<Pick<T, Keys>> & Partial<Omit<T, Keys>>
  : never

export type KeysOfUnion<T> = T extends unknown ? keyof T : never

export type ValuesAtKey<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never

export type Exact<T, Allowed> = T &
  Record<Exclude<KeysOfUnion<T>, KeysOfUnion<Allowed>>, never> &
  (NonNullable<T> extends Record<string, unknown>
    ? {
        [K in keyof T & KeysOfUnion<Allowed>]?: NonNullable<T[K]> extends readonly (infer Item)[]
          ? NonNullable<ValuesAtKey<Allowed, K>> extends readonly (infer AllowedItem)[]
            ? | (
                  | Exact<Exclude<Item, null | undefined>, Exclude<AllowedItem, null | undefined>>
                  | Extract<Item, null | undefined>
                )[]
              | Extract<T[K], null | undefined>
            : T[K]
          : NonNullable<T[K]> extends Record<string, unknown>
            ? NonNullable<ValuesAtKey<Allowed, K>> extends Record<string, unknown>
              ? | Exact<NonNullable<T[K]>, NonNullable<ValuesAtKey<Allowed, K>>>
                | Extract<T[K], null | undefined>
              : T[K]
            : T[K]
      }
    : unknown)

export type ExactUnion<T, Allowed> = T extends unknown ? Exact<T, Allowed> : never

export type InvalidExactAlternative<T, Allowed> = T extends unknown
  ? T extends Exact<T, Allowed>
    ? never
    : true
  : never

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
export type CompareDigit<A extends Digit, B extends Digit> = A extends B
  ? "equal"
  : "0123456789" extends `${string}${A}${string}${B}${string}`
    ? "less"
    : "greater"
type CompareDigitLength<A extends string, B extends string> = A extends `${Digit}${infer AR}`
  ? B extends `${Digit}${infer BR}`
    ? CompareDigitLength<AR, BR>
    : "greater"
  : B extends ""
    ? "equal"
    : "less"
type CompareEqualLengthDigits<
  A extends string,
  B extends string,
> = A extends `${infer AH extends Digit}${infer AR}`
  ? B extends `${infer BH extends Digit}${infer BR}`
    ? CompareDigit<AH, BH> extends "equal"
      ? AR extends ""
        ? "equal"
        : CompareEqualLengthDigits<AR, BR>
      : CompareDigit<AH, BH>
    : never
  : "equal"
export type CompareDigits<A extends string, B extends string> =
  CompareDigitLength<A, B> extends infer Length
    ? Length extends "equal"
      ? CompareEqualLengthDigits<A, B>
      : Length
    : never
export type CompareLength<S extends string, Count extends unknown[] = []> = S extends ""
  ? Count["length"] extends 16
    ? "equal"
    : "short"
  : Count["length"] extends 16
    ? "long"
    : S extends `${string}${infer Rest}`
      ? CompareLength<Rest, [...Count, unknown]>
      : "short"
