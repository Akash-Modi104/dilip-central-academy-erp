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
} from "lucide-react";
import { ProductTour } from "./ProductTour";
import { trackClientActivity } from "@/lib/client-audit";
import type { SessionUser, UserRole } from "@/lib/auth";

interface NavItem {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/profiles",
    label: "360° People Profiles",
    mobileLabel: "Profiles",
    icon: UserCheck,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/students",
    label: "Students",
    icon: Users,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "PARENT"],
  },
  {
    href: "/admissions",
    label: "Admissions",
    icon: UserPlus,
    roles: ["PRINCIPAL", "ADMIN"],
  },
  {
    href: "/academics",
    label: "Academics & Timetable",
    icon: BookOpen,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/attendance",
    label: "Attendance",
    icon: CalendarCheck,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/homework",
    label: "Homework & Diary",
    icon: NotebookPen,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/exams",
    label: "Exams & Report Cards",
    icon: Award,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/fees",
    label: "Fees & Collection",
    icon: CreditCard,
    roles: ["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"],
  },
  {
    href: "/accounts",
    label: "Accounts & Reports",
    icon: Landmark,
    roles: ["ADMIN", "ACCOUNTANT"],
  },
  {
    href: "/certificates",
    label: "Certificates & TC",
    icon: FileBadge2,
    roles: ["PRINCIPAL", "ADMIN", "STUDENT", "PARENT"],
  },
  {
    href: "/documents",
    label: "Documents Vault",
    mobileLabel: "Docs",
    icon: FolderCheck,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER"],
  },
  {
    href: "/transport",
    label: "Transport & Bus",
    icon: Bus,
    roles: ["ADMIN", "ACCOUNTANT", "STUDENT", "PARENT"],
  },
  {
    href: "/library",
    label: "Library",
    icon: Library,
    roles: ["PRINCIPAL", "ADMIN", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/front-office",
    label: "Front Office & Holidays",
    icon: ShieldAlert,
    roles: ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/hr",
    label: "Staff HR & Payroll",
    icon: Briefcase,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "TEACHER"],
  },
  {
    href: "/announcements",
    label: "Announcements",
    icon: Megaphone,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/tools",
    label: "JAC & Fee Calculators",
    icon: Calculator,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/guide",
    label: "User Guide",
    icon: HelpCircle,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/audit",
    label: "Activity Logs",
    icon: ScrollText,
    roles: ["ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "LIBRARIAN"],
  },
  {
    href: "/migration",
    label: "Register Migration (OCR)",
    icon: ScanText,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT"],
  },
  {
    href: "/settings",
    label: "School Settings",
    icon: Settings,
    roles: ["PRINCIPAL", "ADMIN", "ACCOUNTANT", "LIBRARIAN", "TEACHER", "STUDENT", "PARENT"],
  },
  {
    href: "/health",
    label: "API & System Health",
    icon: Activity,
    roles: ["ADMIN"],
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

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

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
    <div className="flex min-h-screen overflow-x-clip bg-slate-50">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex h-dvh w-64 max-w-[85vw] shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:h-dvh lg:translate-x-0 ${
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
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-tour={`nav-${item.href}`}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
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
        <header className="no-print sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-6 lg:px-8">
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
              <h1 className="truncate text-base font-semibold text-slate-900 sm:text-xl">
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

        <main className="min-w-0 flex-1 p-3 pb-24 sm:p-6 lg:p-8 lg:pb-8">{children}</main>

        {/* Mobile Bottom Quick-Nav Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-slate-200 bg-white/95 px-1 py-1.5 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden"
        >
          {visibleNav.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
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
