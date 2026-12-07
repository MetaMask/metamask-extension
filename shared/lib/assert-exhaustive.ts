/**
 * Compile-time exhaustiveness check for `switch` statements and lookups over
 * a union. Call it in the `default` branch with the narrowed value: the call
 * only type-checks when every member of the union has been handled, so adding
 * a member without a case becomes a compile error.
 *
 * It does nothing at runtime. The caller decides what an out-of-contract value
 * (reachable only by bypassing the type system) should do.
 *
 * @param _value - The value left over after every case was handled.
 */
export function assertExhaustive(_value: never): void {
  // Intentionally empty.
}
