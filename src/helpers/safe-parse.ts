/**
 * Safe parsers returning fallback if the parsed value is NaN or infinite.
 */
export function safeParseInt(value: string | undefined, fallback: number): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? fallback : parsed;
}

export function safeParseFloat(value: string | undefined, fallback: number): number {
  const parsed = parseFloat(value ?? '');
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? fallback : parsed;
}
