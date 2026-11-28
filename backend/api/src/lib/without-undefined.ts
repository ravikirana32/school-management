type MutableArrays<T> = T extends readonly (infer U)[] ? MutableArrays<U>[] : T;
type IsAny<T> = 0 extends (1 & T) ? true : false;
type WithoutUndefined<T> = {
  -readonly [K in keyof T as IsAny<T[K]> extends true
    ? (Record<never, never> extends Pick<T, K> ? K : never)
    : undefined extends T[K] ? K : never]?: MutableArrays<Exclude<T[K], undefined>>;
} & {
  -readonly [K in keyof T as IsAny<T[K]> extends true
    ? (Record<never, never> extends Pick<T, K> ? never : K)
    : undefined extends T[K] ? never : K]: MutableArrays<Exclude<T[K], undefined>>;
};

export function withoutUndefined<const T extends object>(value: T): WithoutUndefined<T> {
  const result: Record<PropertyKey, unknown> = {};
  for (const key of Reflect.ownKeys(value)) {
    const entry = value[key as keyof T];
    if (entry !== undefined) result[key] = entry;
  }
  return result as WithoutUndefined<T>;
}
