import { Decimal } from "decimal.js";

/**
 * The engine's single decimal type. 34 significant digits (IEEE 754
 * decimal128) keeps every intermediate exact well beyond display precision.
 */
export const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });
export type Dec = InstanceType<typeof Dec>;

/** Inputs accept decimal strings (preferred), finite numbers or Dec values. */
export type DecimalInput = string | number | Dec;

export function toDec(value: DecimalInput, name: string): Dec {
  let parsed: Dec;
  try {
    parsed = new Dec(value);
  } catch {
    throw new RangeError(`${name} is not a valid number`);
  }
  if (!parsed.isFinite()) throw new RangeError(`${name} must be finite`);
  return parsed;
}
