/**
 * Splits a filter input into normalized, OR-matched terms.
 * A comma separates values; surrounding whitespace and empty values are ignored.
 */
export function splitFilterTerms(value: string | null | undefined): string[] {
  if (!value) return [];

  const terms = value
    .split(",")
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length > 0);

  return [...new Set(terms)];
}

/**
 * Case-insensitive substring match against any of the supplied terms.
 * An empty term list means the filter is inactive.
 */
export function includesAnyTerm(
  value: string | null | undefined,
  terms: readonly string[],
): boolean {
  if (terms.length === 0) return true;

  const haystack = (value ?? "").toLowerCase();
  return terms.some((term) => haystack.includes(term));
}

/**
 * Case-insensitive match of a single character position against any term.
 * Multi-character terms never match because the haystack contributes one character.
 * An empty term list means the filter is inactive.
 */
export function matchesAnyCharacterAt(
  value: string,
  index: number,
  terms: readonly string[],
): boolean {
  if (terms.length === 0) return true;

  const character = value[index]?.toLowerCase();
  return terms.some((term) => term === character);
}
