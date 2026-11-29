"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { DASHBOARD_NAV_GROUPS } from "./dashboardNavigation";

export default function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useEffect(() => {
    if (!isMobileOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isMobileOpen]);

  return (
    <div className="flex min-h-[calc(100vh-72px)] flex-1 overflow-x-clip bg-[#faf8f5] text-[#30283a]">
      {isMobileOpen && (
        <button
          type="button"
          aria-label="Close workspace navigation"
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 z-30 bg-[#30283a]/35 md:hidden"
        />
      )}

      <aside
        className={`fixed bottom-0 left-0 top-[72px] z-40 flex w-72 flex-col border-r border-[#e9e3eb] bg-white transition-[width,transform] duration-200 md:sticky md:top-[72px] md:h-[calc(100vh-72px)] md:translate-x-0 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${isCollapsed ? "md:w-[84px]" : "md:w-64"}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#f0ebf2] px-4">
          <Link
            href="/dashboard"
            aria-label="Kindred creator workspace overview"
            className="flex items-center gap-3 font-serif text-xl font-semibold text-[#59406f]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#eee8f2] text-lg text-[#75558c]">
              K
            </span>
            <span className={isCollapsed ? "md:sr-only" : ""}>Kindred</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="rounded-lg px-2 py-1 text-sm text-[#827a89] hover:bg-[#f7f3f8] md:hidden"
            aria-label="Close workspace navigation"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => setIsCollapsed((collapsed) => !collapsed)}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
            aria-controls="creator-workspace-navigation"
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden h-9 w-9 items-center justify-center rounded-xl text-lg text-[#75558c] hover:bg-[#f7f3f8] md:flex"
          >
            {isCollapsed ? "⇥" : "⇤"}
          </button>
        </div>

        <nav
          id="creator-workspace-navigation"
          aria-label="Creator workspace"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-5"
        >
          {DASHBOARD_NAV_GROUPS.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2
                className={`mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a098a5] ${
                  isCollapsed ? "md:sr-only" : ""
                }`}
              >
                {group.label}
              </h2>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-label={item.label}
                        aria-current={isActive ? "page" : undefined}
                        title={item.label}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm transition-colors ${
                          isActive
                            ? "bg-[#eee8f2] font-medium text-[#59406f]"
                            : "text-[#62596b] hover:bg-[#faf8f5] hover:text-[#59406f]"
                        } ${isCollapsed ? "md:justify-center md:px-0" : ""}`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#faf8f5] text-base text-[#75558c]"
                        >
                          {item.icon}
                        </span>
                        <span className={isCollapsed ? "md:sr-only" : ""}>
                          {item.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        <div className={`border-t border-[#f0ebf2] p-4 text-xs text-[#827a89] ${isCollapsed ? "md:sr-only" : ""}`}>
          A little space to create.
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex min-h-16 items-center gap-3 border-b border-[#e9e3eb] bg-white/90 px-4 sm:px-7">
          <button
            type="button"
            onClick={() => setIsMobileOpen(true)}
            aria-label="Open workspace navigation"
            aria-expanded={isMobileOpen}
            aria-controls="creator-workspace-navigation"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e9e3eb] text-lg text-[#75558c] hover:bg-[#f7f3f8] md:hidden"
          >
            ☰
          </button>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#a098a5]">
              Creator workspace
            </p>
            <p className="text-sm font-medium text-[#59406f]">
              {DASHBOARD_NAV_GROUPS.flatMap((group) => group.items).find(
                (item) => item.href === pathname,
              )?.label ?? "Workspace"}
            </p>
          </div>
        </header>

        <main id="dashboard-main" className="min-w-0 overflow-x-clip px-4 py-7 sm:px-7 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
