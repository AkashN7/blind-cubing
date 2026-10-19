export type MemoDiagnostics = {
  missing: string[];
  extras: string[];
  shared: string[];
  parityWarning: boolean;
  cycleWarning: boolean;
  orientationWarning: boolean;
  summary: string;
};

export function analyzeMemoMismatch(expected: string[], actual: string[]): MemoDiagnostics {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);

  const missing = expected.filter((item) => !actualSet.has(item));
  const extras = actual.filter((item) => !expectedSet.has(item));
  const shared = expected.filter((item) => actualSet.has(item));

  const parityWarning = expected.length > 0 && actual.length > 0 && missing.length === 0 && extras.length !== 0;
  const cycleWarning = expected.length > 0 && actual.length > 0 && actual.length !== expected.length;
  const orientationWarning = expected.length > 0 && actual.length > 0 && shared.length > 0 && (missing.length > 0 || extras.length > 0);

  return {
    missing,
    extras,
    shared,
    parityWarning,
    cycleWarning,
    orientationWarning,
    summary: missing.length === 0 && extras.length === 0
      ? "Memo matches the target set."
      : `Missing: ${missing.join(" ") || "none"}. Extras: ${extras.join(" ") || "none"}.`,
  };
}
