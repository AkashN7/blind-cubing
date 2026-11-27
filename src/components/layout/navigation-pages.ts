export interface NavigationPage {
  id: string;
  title: string;
  description: string;
  destination: string;
}

export const NAVIGATION_PAGES: NavigationPage[] = [
  {
    id: "home",
    title: "Home",
    description: "Dashboard and quick links",
    destination: "/",
  },
  {
    id: "learn",
    title: "Learn 3BLD",
    description: "Tutorials for Speffz, OP, M2, and 3-Style",
    destination: "/learn",
  },
  {
    id: "memo",
    title: "Memo manager",
    description: "Manage letter-pair words and subsets",
    destination: "/memo",
  },
  {
    id: "memo-trainer",
    title: "Memo trainer",
    description: "Drill memo words with spaced repetition",
    destination: "/memo/train",
  },
  {
    id: "algorithms",
    title: "Algorithm manager",
    description: "Manage algorithms and training subsets",
    destination: "/algorithms",
  },
  {
    id: "algorithm-trainer",
    title: "Algorithm trainer",
    description: "Practice algorithms with timed drills",
    destination: "/algorithms/train",
  },
  {
    id: "algorithm-validator",
    title: "Algorithm validator",
    description: "Check algorithms against any buffer",
    destination: "/algorithms/validator",
  },
  {
    id: "cubie-trainer",
    title: "Cubie trainer",
    description: "Identify Speffz letters on a single edge or corner",
    destination: "/cubie-trainer",
  },
  {
    id: "scramble",
    title: "Scramble trainer",
    description: "Practice and verify memo from scrambles",
    destination: "/scramble-trainer",
  },
  {
    id: "timer",
    title: "Timer",
    description: "Time blindfold solves",
    destination: "/timer",
  },
  {
    id: "stats",
    title: "Statistics",
    description: "Review solve performance",
    destination: "/stats",
  },
  {
    id: "settings",
    title: "Settings",
    description: "Configure the app",
    destination: "/settings",
  },
];
