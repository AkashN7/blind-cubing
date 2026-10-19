const STANDALONE_SEPARATOR_PATTERN = /^[:,/]+$/;

export function tokenizeAlgorithmNotation(sequence: string): string[] {
  const tokens = sequence.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const steps: string[] = [];

  for (const token of tokens) {
    if (STANDALONE_SEPARATOR_PATTERN.test(token) && steps.length > 0) {
      steps[steps.length - 1] = `${steps[steps.length - 1]} ${token}`;
      continue;
    }
    steps.push(token);
  }

  return steps;
}
