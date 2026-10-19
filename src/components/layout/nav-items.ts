import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Clock,
  Home,
  LayoutGrid,
  Repeat,
  Settings,
  Shuffle,
  Type,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/learn", label: "Learn", icon: BookOpen },
  { to: "/memo", label: "Memo", icon: Type },
  { to: "/algorithms", label: "Algorithms", icon: LayoutGrid },
  { to: "/scramble-trainer", label: "Scramble", icon: Shuffle },
  { to: "/timer", label: "Timer", icon: Clock },
  { to: "/stats", label: "Stats", icon: Repeat },
  { to: "/settings", label: "Settings", icon: Settings },
];
