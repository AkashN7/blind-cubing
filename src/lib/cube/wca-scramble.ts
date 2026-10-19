const MOVE_FACES = ["R", "U", "L", "D", "F", "B"] as const;
const TURN_SUFFIXES = ["", "2", "'"] as const;
const OPPOSITE_FACES: Record<string, string> = {
  R: "L",
  L: "R",
  U: "D",
  D: "U",
  F: "B",
  B: "F",
};

let workerPreference: Promise<void> | null = null;

function applyWorkerPreference(): Promise<void> {
  workerPreference ??= import("cubing/search").then(({ setSearchDebug }) => {
    setSearchDebug({ prioritizeEsbuildWorkaroundForWorkerInstantiation: true });
  });
  return workerPreference;
}

export async function generateWcaScramble(): Promise<string> {
  const { randomScrambleForEvent } = await import("cubing/scramble");
  await applyWorkerPreference();
  const scramble = await randomScrambleForEvent("333bf");
  return scramble.toString();
}

export function generateFallbackScramble(length = 20): string {
  const moves: string[] = [];
  let previousFace: string | null = null;
  let previousTurn: string | null = null;

  for (let index = 0; index < length; index += 1) {
    const candidates = MOVE_FACES.filter(
      (face) => face !== previousFace && OPPOSITE_FACES[face] !== previousFace,
    );
    const nextFace =
      candidates[Math.floor(Math.random() * candidates.length)] ??
      MOVE_FACES[Math.floor(Math.random() * MOVE_FACES.length)];

    let turnSuffix =
      TURN_SUFFIXES[Math.floor(Math.random() * TURN_SUFFIXES.length)];
    if (previousTurn === turnSuffix && turnSuffix !== "") {
      turnSuffix = "";
    }

    moves.push(`${nextFace}${turnSuffix}`);
    previousFace = nextFace;
    previousTurn = turnSuffix;
  }

  return moves.join(" ");
}

export async function generateScramble(length = 20): Promise<string> {
  try {
    return await generateWcaScramble();
  } catch {
    return generateFallbackScramble(length);
  }
}
