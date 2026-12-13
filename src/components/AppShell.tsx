"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  BookOpen,
  CalendarCheck,
  Award,
  CreditCard,
  Briefcase,
  Megaphone,
  LogOut,
  GraduationCap,
  Menu,
  X,
  FileBadge2,
  NotebookPen,
  Bus,
  Library,
  ShieldAlert,
  Settings,
  Landmark,
  Calculator,
  HelpCircle,
  ScrollText,
  ScanText,
  Activity,
  UserCheck,
  FolderCheck,
  ChevronDown,
} from "lucide-react";
import { ProductTour } from "./ProductTour";
import { trackClientActivity } from "@/lib/client-audit";
import type { SessionUser, UserRole } from "@/lib/auth";

import { canOpen, type ModuleKey } from "@/lib/access";

interface NavItem {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;

}

const NAV_GROUPS = [
  { title: "Student records", paths: ["/profiles", "/admissions", "/certificates", "/documents"] },
  { title: "Teaching & exams", paths: ["/academics", "/homework", "/exams"] },
  { title: "School operations", paths: ["/transport", "/library", "/front-office", "/hr", "/announcements"] },
  { title: "Tools & help", paths: ["/tools", "/guide"] },
  { title: "Administration", paths: ["/audit", "/migration", "/settings", "/health"] },
];

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/profiles",
    label: "360° People Profiles",
    mobileLabel: "Profiles",
    icon: UserCheck,
  },
  {
    href: "/students",
    label: "Students",
    icon: Users,
  },
  {
    href: "/admissions",
    label: "Admissions",
    icon: UserPlus,
  },
  {
    href: "/academics",
    label: "Academics & Timetable",
    icon: BookOpen,
  },
  {
    href: "/attendance",
    label: "Attendance",
    icon: CalendarCheck,
  },
  {
    href: "/homework",
    label: "Homework & Diary",
    icon: NotebookPen,
  },
  {
    href: "/exams",
    label: "Exams & Report Cards",
    icon: Award,
  },
  {
    href: "/fees",
    label: "Fees & Collection",
    icon: CreditCard,
  },
  {
    href: "/accounts",
    label: "Accounts & Reports",
    icon: Landmark,
  },
  {
    href: "/certificates",
    label: "Certificates & TC",
    icon: FileBadge2,
  },
  {
    href: "/documents",
    label: "Documents Vault",
    mobileLabel: "Docs",
    icon: FolderCheck,
  },
  {
    href: "/transport",
    label: "Transport & Bus",
    icon: Bus,
  },
  {
    href: "/library",
    label: "Library",
    icon: Library,
  },
  {
    href: "/front-office",
    label: "Front Office & Holidays",
    icon: ShieldAlert,
  },
  {
    href: "/hr",
    label: "Staff HR & Payroll",
    icon: Briefcase,
  },
  {
    href: "/announcements",
    label: "Announcements",
    icon: Megaphone,
  },
  {
    href: "/tools",
    label: "JAC & Fee Calculators",
    icon: Calculator,
  },
  {
    href: "/guide",
    label: "User Guide",
    icon: HelpCircle,
  },
  {
    href: "/audit",
    label: "Activity Logs",
    icon: ScrollText,
  },
  {
    href: "/migration",
    label: "Register Migration (OCR)",
    icon: ScanText,
  },
  {
    href: "/settings",
    label: "School Settings",
    icon: Settings,
  },
  {
    href: "/health",
    label: "API & System Health",
    icon: Activity,
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Owner / Admin",
  PRINCIPAL: "Principal",
  ACCOUNTANT: "Accountant / Bursar",
  LIBRARIAN: "Librarian",
  TEACHER: "Faculty",
  STUDENT: "Student",
  PARENT: "Parent / Guardian",
};

export function AppShell({
  user,
  title,
  subtitle,
  actions,
  children,
}: {
  user: SessionUser;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const [offline, setOffline] = React.useState(false);
  React.useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  const visibleNav = NAV_ITEMS.filter((item) => canOpen(user, item.href.slice(1) as ModuleKey));

  // Group only authorised destinations. Small menus stay flat.
  const groups = visibleNav.length <= 8 ? [] : NAV_GROUPS.map(group => ({
    title: group.title,
    links: visibleNav.filter(item => group.paths.includes(item.href)),
  }));
  const daily = visibleNav.filter(item => !groups.some(group => group.links.includes(item)));
  const mobileLinks = visibleNav.slice(0, 4);
  const fees = visibleNav.find(item => item.href === "/fees");
  if (fees && !mobileLinks.includes(fees)) mobileLinks[3] = fees;

  function renderNavLink(item: NavItem) {
    const Icon = item.icon;
    const active =
      item.href === "/"
        ? pathname === "/"
        : pathname.startsWith(item.href);
    return (
      <Link
        key={item.href}
        prefetch={false}
        href={item.href}
        aria-current={active ? "page" : undefined}
        data-tour={`nav-${item.href}`}
        onClick={() => setMobileOpen(false)}
        className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 ${
          active
            ? "bg-indigo-50 text-indigo-800 shadow-[inset_3px_0_0_#4f46e5]"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <Icon
          className={`h-4 w-4 ${
            active ? "text-indigo-600" : "text-slate-400"
          }`}
        />
        <span>{item.label}</span>
      </Link>
    );
  }

  // Record page navigation automatically for Admin complete-trail auditability
  useEffect(() => {
    trackClientActivity({
      action: "PAGE_VIEW",
      entity: "Navigation",
      entityId: pathname,
      details: `Viewed ${title} (${pathname})`,
      path: pathname,
    });
  }, [pathname, title]);

  // Silent session keep-alive: renews sliding cookie during long shifts without interrupting the user
  useEffect(() => {
    let lastPing = Date.now();
    const keepAlive = () => {
      if (Date.now() - lastPing < 10 * 60 * 1000) return;
      lastPing = Date.now();
      fetch("/api/auth/me", { credentials: "same-origin" }).catch(() => {});
    };
    const timer = setInterval(keepAlive, 20 * 60 * 1000);
    const onFocus = () => {
      if (document.visibilityState === "visible") keepAlive();
    };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  async function handleLogout() {
    const success = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    }).then((response) => response.ok).catch(() => false);
    if (!success) {
      window.alert("Could not sign out. Please try again.");
      return;
    }
    window.location.assign("/login");
  }

  return (
    <div className="flex min-h-screen overflow-x-clip bg-slate-50 bg-linear-to-b from-indigo-50/60 to-transparent bg-[length:100%_22rem] bg-no-repeat print:bg-none">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex h-dvh w-64 max-w-[85vw] shrink-0 flex-col border-r border-slate-200 bg-white shadow-[4px_0_24px_-16px_rgba(30,41,59,0.16)] transition-transform lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:h-dvh lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/images/school-crest.png"
              alt="DCA Crest"
              className="h-9 w-9 rounded-full border border-rose-200 bg-[#fffaf3] object-contain p-0.5 shadow-sm"
            />
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900">
                Dilip Central Academy
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Light of Knowledge · Mandu
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {daily.map(renderNavLink)}
          {groups.map(({ title, links }) => {
            if (!links.length) return null;
            if (links.length === 1) return renderNavLink(links[0]);
            return (
              <details key={title + pathname} open={links.some(item => pathname === item.href || pathname.startsWith(item.href + "/"))} className="group">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
                  {title}
                  <ChevronDown aria-hidden className="h-4 w-4 text-slate-500 group-open:rotate-180" />
                </summary>
                <div className="ml-3 space-y-0.5 border-l border-slate-200 pl-1">{links.map(renderNavLink)}</div>
              </details>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
              {user.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">
                {user.name}
              </div>
              <div className="truncate text-xs text-slate-500">
                {ROLE_LABELS[user.role]}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch Account / Sign Out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200 bg-white/95 px-3 py-2.5 shadow-xs backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0" data-tour="page-header">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-xl">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-slate-500 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {actions}
            <ProductTour user={user} onSetMobileNav={setMobileOpen} />
            {pathname !== "/guide" && (
              <Link
                href="/guide"
                data-tour="header-guide"
                title="Open ERP User Guide"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-indigo-700"
              >
                <HelpCircle className="h-3.5 w-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Guide</span>
              </Link>
            )}
            <button
              type="button"
              data-tour="header-logout"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main id="school-workspace" className="min-w-0 flex-1 p-3 pb-24 sm:p-6 lg:p-8 lg:pb-8">{offline && <div role="alert" className="sticky top-0 z-30 mb-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">Offline · इंटरनेट बंद है। Keep this page open. Check saved records after reconnecting before trying again.</div>}{children}</main>

        {/* Mobile Bottom Quick-Nav Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-slate-200 bg-white/95 px-1 py-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden"
        >
          {mobileLinks.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                prefetch={false}
                href={item.href}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition ${
                  active ? "text-indigo-700" : "text-slate-500"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-indigo-600" : "text-slate-400"}`} />
                <span className="max-w-full truncate px-1">{item.mobileLabel || item.label.split(" ")[0]}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-medium text-slate-600"
          >
            <Menu className="h-4 w-4 text-slate-500" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
