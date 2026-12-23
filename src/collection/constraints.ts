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

export type ExactUnion<T, Allowed> = T extends unknown ? Exact<T, Allowed> : never

export type InvalidExactAlternative<T, Allowed> = T extends unknown
  ? T extends Exact<T, Allowed>
    ? never
    : true
  : never
