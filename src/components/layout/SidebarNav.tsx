import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import {
  NAV_ITEMS,
  isNavLink,
  isNavSection,
  type NavSectionItem,
} from "@/components/layout/nav-items";
import { sidebarLabelClass } from "@/components/layout/sidebar-label";
import { cn } from "@/lib/utils";

function isSectionActive(section: NavSectionItem, pathname: string) {
  return section.children.some(
    (child) => pathname === child.to || pathname.startsWith(`${child.to}/`),
  );
}

function getOpenSections(pathname: string): Record<string, boolean> {
  return Object.fromEntries(
    NAV_ITEMS.filter(isNavSection).map((section) => [
      section.id,
      isSectionActive(section, pathname),
    ]),
  );
}

interface SidebarNavProps {
  collapsed: boolean;
  onNavigate?: () => void;
  onExpandSection?: () => void;
}

export function SidebarNav({
  collapsed,
  onNavigate,
  onExpandSection,
}: SidebarNavProps) {
  const location = useLocation();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    getOpenSections(location.pathname),
  );

  useEffect(() => {
    setOpenSections((current) => {
      const next = { ...current };
      let changed = false;

      for (const item of NAV_ITEMS) {
        if (
          isNavSection(item) &&
          isSectionActive(item, location.pathname) &&
          !next[item.id]
        ) {
          next[item.id] = true;
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [location.pathname]);

  return (
    <nav
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto p-3",
        collapsed && "pr-2",
      )}
    >
      {NAV_ITEMS.map((item) => {
        if (isNavLink(item)) {
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center rounded-md text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  collapsed ? "w-10 justify-center gap-0" : "w-full gap-2",
                  isActive && "bg-accent text-accent-foreground",
                )
              }
            >
              <span className="flex size-10 shrink-0 items-center justify-center">
                <item.icon className="size-4" />
              </span>
              <span className={sidebarLabelClass(collapsed)}>{item.label}</span>
            </NavLink>
          );
        }

        const sectionActive = isSectionActive(item, location.pathname);
        const sectionOpen = openSections[item.id] ?? false;
        const sectionExpanded = !collapsed && sectionOpen;
        const submenuId = `sidebar-${item.id}-submenu`;

        return (
          <div key={item.id}>
            <button
              type="button"
              onClick={() => {
                if (collapsed) {
                  onExpandSection?.();
                  setOpenSections((current) => ({
                    ...current,
                    [item.id]: true,
                  }));
                  return;
                }

                setOpenSections((current) => ({
                  ...current,
                  [item.id]: !current[item.id],
                }));
              }}
              title={collapsed ? item.label : undefined}
              aria-expanded={sectionExpanded}
              aria-controls={submenuId}
              className={cn(
                "flex w-full items-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                collapsed ? "w-10 justify-center gap-0" : "gap-2",
                sectionActive
                  ? collapsed
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <span className="flex size-10 shrink-0 items-center justify-center">
                <item.icon className="size-4" />
              </span>
              <span className={sidebarLabelClass(collapsed)}>{item.label}</span>
              {!collapsed && (
                <ChevronDown
                  className={cn(
                    "mr-2 ml-auto size-4 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none",
                    sectionOpen && "rotate-180",
                  )}
                />
              )}
            </button>
            <div
              id={submenuId}
              inert={collapsed || !sectionOpen}
              aria-hidden={collapsed || !sectionOpen}
              className={cn(
                "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
                sectionExpanded
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="mt-1 ml-5 space-y-1 border-l pl-3">
                  {item.children.map((child) => (
                    <NavLink
                      key={child.to}
                      to={child.to}
                      end={child.end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          "flex min-w-0 items-center overflow-hidden whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isActive && "bg-accent text-accent-foreground",
                        )
                      }
                    >
                      <span className="min-w-0 truncate">{child.label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
