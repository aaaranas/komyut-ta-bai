/** Small guards shared by the request parsers. */
export const oneOf = <T extends string>(value: unknown, options: readonly T[]): value is T =>
  typeof value === "string" && (options as readonly string[]).includes(value);

export const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export const trimmed = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
