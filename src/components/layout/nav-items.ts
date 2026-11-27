import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Box,
  Clock,
  Home,
  LayoutGrid,
  Repeat,
  Settings,
  Shuffle,
  Type,
} from "lucide-react";

export interface NavChild {
  to: string;
  label: string;
  end?: boolean;
}

export interface NavLinkItem {
  kind: "link";
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface NavSectionItem {
  kind: "section";
  id: string;
  label: string;
  icon: LucideIcon;
  children: NavChild[];
}

export type NavItem = NavLinkItem | NavSectionItem;

export function isNavLink(item: NavItem): item is NavLinkItem {
  return item.kind === "link";
}

export function isNavSection(item: NavItem): item is NavSectionItem {
  return item.kind === "section";
}

export const NAV_ITEMS: NavItem[] = [
  { kind: "link", to: "/", label: "Home", icon: Home, end: true },
  { kind: "link", to: "/learn", label: "Learn", icon: BookOpen },
  {
    kind: "section",
    id: "memo",
    label: "Memo",
    icon: Type,
    children: [
      { to: "/memo", label: "Memo manager", end: true },
      { to: "/memo/train", label: "Memo trainer" },
    ],
  },
  {
    kind: "section",
    id: "algorithms",
    label: "Algorithms",
    icon: LayoutGrid,
    children: [
      { to: "/algorithms", label: "Algorithm manager", end: true },
      { to: "/algorithms/train", label: "Algorithm trainer" },
      { to: "/algorithms/validator", label: "Algorithm validator" },
    ],
  },
  {
    kind: "link",
    to: "/cubie-trainer",
    label: "Cubie trainer",
    icon: Box,
  },
  {
    kind: "link",
    to: "/scramble-trainer",
    label: "Scramble trainer",
    icon: Shuffle,
  },
  { kind: "link", to: "/timer", label: "Timer", icon: Clock },
  { kind: "link", to: "/stats", label: "Statistics", icon: Repeat },
  { kind: "link", to: "/settings", label: "Settings", icon: Settings },
];
