import { Link, Navigate, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  CalendarRange,
  BookOpen,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  ListTree,
  Menu,
  RotateCcw,
  ShieldCheck,
  Building2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { initials } from "@/domain/format";
import type { Role } from "@/domain/types";
import { ROLE_LABEL } from "@/domain/workflow";
import { cn } from "@/lib/utils";
import { IS_PROTOTYPE_DATA, resetPrototypeData } from "@/services";
import { SessionProvider, useSession } from "./session";

interface NavItem {
  to:
  | "/"
  | "/criteria"
  | "/periods"
  | "/my-assessment"
  | "/my-results"
  | "/my-profile"
  | "/reviews"
  | "/knowledge"
  | "/hr-assignments"
  | "/hr"
  | "/admin-monitoring";
  label: string;
  icon: LucideIcon;
  roles?: Role[];
  requireHr?: boolean;
}

const NAV: NavItem[] = [
  { to: "/", label: "ภาพรวม", icon: LayoutDashboard, roles: ["admin", "personnel"] },
  { to: "/knowledge", label: "ศูนย์คู่มือและประชาสัมพันธ์", icon: BookOpen, roles: ["admin", "personnel"] },
  { to: "/my-assessment", label: "แบบประเมินของฉัน", icon: FileText, roles: ["personnel"] },
  { to: "/my-results", label: "ผลการประเมินของฉัน", icon: ClipboardCheck, roles: ["personnel"] },
  { to: "/my-profile", label: "โปรไฟล์ของฉัน", icon: FileText, roles: ["personnel"] },
  { to: "/hr", label: "ขอบเขต HR", icon: Building2, requireHr: true },
  { to: "/reviews", label: "ตรวจประเมิน", icon: ClipboardCheck, roles: ["admin"] },
  { to: "/criteria", label: "เกณฑ์การประเมิน", icon: ListTree, roles: ["admin"] },
  { to: "/periods", label: "รอบและฉบับเกณฑ์", icon: CalendarRange, roles: ["admin"] },
  { to: "/hr-assignments", label: "จัดการสิทธิ์ HR", icon: ShieldCheck, roles: ["admin"] },
  { to: "/admin-monitoring", label: "ติดตามผลทั้งมหาวิทยาลัย", icon: BarChart3, roles: ["admin"] },
];

function Brand() {
  return (
    <div className="flex items-center gap-3 border-b border-sidebar-border px-5 py-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-primary/10 bg-white p-1.5">
        <img src="/Rmutp.png" alt="" className="size-full object-contain" />
      </span>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[15px] font-semibold tracking-tight">ระบบประเมินภาระงาน</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">บุคลากรสายวิชาการ</p>
      </div>
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user, hrScope } = useSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (!user) return null;
  const visibleItems = NAV.filter(
    (item) =>
      (item.roles ? item.roles.includes(user.role) : false) ||
      (item.requireHr ? hrScope.hasHrAccess : false),
  );
  return (
    <nav aria-label="เมนูหลัก" className="flex flex-col gap-1.5 px-3 py-4">
      {visibleItems.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            {...(onNavigate ? { onClick: onNavigate } : {})}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-md border-l-2 border-transparent px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "border-primary bg-primary-soft font-semibold text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <item.icon className={cn("size-4.5 shrink-0", active && "text-primary")} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function UserMenu() {
  const { user, hrScope, signOut } = useSession();
  const navigate = useNavigate();
  if (!user) return null;
  const roleLabel = hrScope.hasHrAccess
    ? `${ROLE_LABEL[user.role]} · HR ประจำคณะ`
    : ROLE_LABEL[user.role];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-11 gap-2.5 rounded-md px-2 py-1.5 hover:bg-primary-soft/70"
          aria-label="บัญชีผู้ใช้"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            {initials(user.name)}
          </span>
          <span className="hidden min-w-0 text-left leading-tight sm:block">
            <span className="block max-w-44 truncate text-sm font-medium">{user.name}</span>
            <span className="block text-xs text-muted-foreground">{roleLabel}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-medium">{user.name}</p>
          <p className="text-xs text-muted-foreground">{roleLabel}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void signOut().then(() => void navigate({ to: "/login" }));
          }}
        >
          <RotateCcw className="size-4" aria-hidden />
          ออกจากระบบ
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void resetPrototypeData().then(() => {
              toast.success("คืนค่าข้อมูลตัวอย่างแล้ว");
              window.location.reload();
            });
          }}
        >
          <RotateCcw className="size-4" aria-hidden />
          คืนค่าข้อมูลตัวอย่างทั้งหมด
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ShellSkeleton() {
  return (
    <div
      className="flex min-h-screen items-center justify-center"
      role="status"
      aria-label="กำลังโหลด"
    >
      <div className="w-64 space-y-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        ข้ามไปยังเนื้อหา
      </a>
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <Brand />
        <Navigation />
        {IS_PROTOTYPE_DATA && (
          <p className="mt-auto border-t px-5 py-4 text-xs leading-relaxed text-muted-foreground">
            ข้อมูลตัวอย่างเก็บอยู่ในเบราว์เซอร์นี้เท่านั้น ยังไม่ได้เชื่อมต่อกับระบบหลังบ้าน
          </p>
        )}
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-card/95 px-4 sm:px-7">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="เปิดเมนู">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 max-w-[85vw] p-0">
              <SheetTitle className="sr-only">เมนูหลัก</SheetTitle>
              <Brand />
              <Navigation onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
          <p className="min-w-0 truncate text-sm font-medium lg:hidden">ระบบประเมินภาระงาน</p>
          <div className="ml-auto">
            <UserMenu />
          </div>
        </header>
        <main
          id="main"
          className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-7 sm:px-7 lg:px-9 lg:py-9"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

/** Application frame. Everything inside renders in the browser only (data lives in browser storage). */
export function AppShell({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <ShellSkeleton />;
  return (
    <SessionProvider fallback={<ShellSkeleton />}>
      <AppShellContent>{children}</AppShellContent>
    </SessionProvider>
  );
}

function AppShellContent({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, isLoading } = useSession();
  if (pathname === "/login") {
    return <>{children}</>;
  }
  if (isLoading) return <ShellSkeleton />;
  if (!user) return <Navigate to="/login" />;
  return <Frame>{children}</Frame>;
}
