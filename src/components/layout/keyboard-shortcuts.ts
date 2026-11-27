export interface Shortcut {
  keys: string[];
  combo?: boolean;
  action: string;
}

export interface ShortcutGroup {
  title: string;
  shortcuts: Shortcut[];
}

export interface ShortcutGuide {
  pageLabel: string;
  groups: ShortcutGroup[];
}

interface ShortcutContext {
  isMac: boolean;
  timerMultiPhase: boolean;
}

const commandKey = (isMac: boolean) => (isMac ? "⌘" : "Ctrl");
const altKey = (isMac: boolean) => (isMac ? "⌥" : "Alt");

function globalShortcuts({ isMac }: ShortcutContext): Shortcut[] {
  return [
    { keys: ["?"], action: "Show this shortcut guide" },
    {
      keys: [commandKey(isMac), "K"],
      combo: true,
      action: "Search all pages",
    },
  ];
}

const PAGE_SHORTCUTS: Record<
  string,
  { label: string; shortcuts: (context: ShortcutContext) => Shortcut[] }
> = {
  "/": { label: "Home", shortcuts: () => [] },
  "/learn": { label: "Learn", shortcuts: () => [] },
  "/memo": { label: "Memo manager", shortcuts: () => [] },
  "/memo/train": {
    label: "Memo trainer",
    shortcuts: ({ isMac }) => [
      { keys: ["Tab"], action: "Reveal the memo word (marks it incorrect)" },
      { keys: ["Enter"], action: "Submit the typed memo word" },
      {
        keys: [altKey(isMac), "←/→"],
        combo: true,
        action: "Go to the previous or next memo pair",
      },
    ],
  },
  "/algorithms": { label: "Algorithm manager", shortcuts: () => [] },
  "/algorithms/train": {
    label: "Algorithm trainer",
    shortcuts: ({ isMac }) => [
      {
        keys: ["Space"],
        action: "Hold to arm, release to start; press again to stop the timer",
      },
      { keys: ["Esc"], action: "Reset the timer without recording" },
      { keys: ["Tab"], action: "Reveal the full algorithm (uses a hint)" },
      {
        keys: ["→"],
        action: "Reveal the next algorithm move (uses a hint)",
      },
      { keys: ["←"], action: "Hide the last revealed algorithm move" },
      {
        keys: [altKey(isMac), "←/→"],
        combo: true,
        action: "Go to the previous or next algorithm",
      },
    ],
  },
  "/algorithms/validator": {
    label: "Algorithm validator",
    shortcuts: () => [],
  },
  "/cubie-trainer": {
    label: "Cubie trainer",
    shortcuts: () => [
      {
        keys: ["←/→/↑/↓"],
        action: "Rotate the cube when the cube view is focused",
      },
      {
        keys: ["Enter"],
        action: "Check the letter, or start a new piece after a correct answer",
      },
    ],
  },
  "/scramble-trainer": {
    label: "Scramble trainer",
    shortcuts: ({ isMac }) => [
      { keys: ["Tab"], action: "Move between memo fields" },
      {
        keys: [altKey(isMac), "M"],
        combo: true,
        action: "Focus the Edges memo field",
      },
      { keys: ["Enter"], action: "Verify memo from a memo field" },
      {
        keys: [commandKey(isMac), "Enter"],
        combo: true,
        action: "Verify memo from anywhere on the page",
      },
      {
        keys: [altKey(isMac), "S"],
        combo: true,
        action: "Show or hide the solution",
      },
      {
        keys: [altKey(isMac), "N"],
        combo: true,
        action: "Generate a new scramble",
      },
    ],
  },
  "/timer": {
    label: "Timer",
    shortcuts: ({ timerMultiPhase }) => [
      {
        keys: ["Space"],
        action: timerMultiPhase
          ? "Hold to arm, then release to start memo"
          : "Hold to arm, then release to start the timer",
      },
      ...(timerMultiPhase
        ? [
            {
              keys: ["Space"],
              action: "Press after memo to start execution",
            },
          ]
        : []),
      { keys: ["Space"], action: "Press while running to stop the attempt" },
      { keys: ["Esc"], action: "Cancel or reset the current timer" },
    ],
  },
  "/stats": { label: "Statistics", shortcuts: () => [] },
  "/settings": { label: "Settings", shortcuts: () => [] },
};

function normalizePathname(pathname: string): string {
  if (pathname === "/") return pathname;
  return pathname.replace(/\/+$/, "") || "/";
}

export function getShortcutGuide(
  pathname: string,
  context: ShortcutContext,
): ShortcutGuide {
  const page = PAGE_SHORTCUTS[normalizePathname(pathname)];
  const pageShortcuts = page?.shortcuts(context) ?? [];

  return {
    pageLabel: page?.label ?? "This page",
    groups: [
      ...(pageShortcuts.length > 0
        ? [{ title: "On this page", shortcuts: pageShortcuts }]
        : []),
      { title: "Everywhere", shortcuts: globalShortcuts(context) },
    ],
  };
}
