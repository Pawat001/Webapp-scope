import { AlertTriangle, Check, Loader2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Role } from "@/domain/types";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 border-l-2 border-primary/55 pl-4">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight">{title}</h1>
        {description && (
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">{actions}</div>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <span className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ rows = 5 }: { rows?: number }) {
  return (
    <div className="surface space-y-3 p-5" role="status" aria-label="กำลังโหลดข้อมูล">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cn("h-5", i % 3 === 0 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="surface" role="alert">
      <EmptyState
        icon={AlertTriangle}
        title="โหลดข้อมูลไม่สำเร็จ"
        description={message}
        action={
          onRetry && (
            <Button variant="outline" onClick={onRetry}>
              ลองอีกครั้ง
            </Button>
          )
        }
      />
    </div>
  );
}

export type SaveState = "idle" | "saving" | "saved" | "error";

export function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 text-xs",
        state === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {state === "saving" && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {state === "saved" && <Check className="size-3.5 text-success" aria-hidden />}
      {state === "error" && <AlertTriangle className="size-3.5" aria-hidden />}
      {state === "saving" ? "กำลังบันทึก…" : state === "saved" ? "บันทึกแล้ว" : "บันทึกไม่สำเร็จ"}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "brand";
}) {
  return (
    <div
      className={cn(
        "surface min-h-28 px-5 py-4",
        tone === "brand" && "border-primary/25 bg-primary-soft",
      )}
    >
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="tabular mt-2 text-[1.65rem] font-semibold leading-tight tracking-tight">
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** UI route guard. The API/service must still enforce every permission. */
export function RoleGate({
  roles,
  requireHr = false,
  children,
}: {
  roles?: Role[];
  requireHr?: boolean;
  children: ReactNode;
}) {
  const { user, hrScope, isHrScopeLoading, isLoading } = useSession();
  if (isLoading || (requireHr && isHrScopeLoading)) return <LoadingBlock />;
  if (!user) return <Navigate to="/login" />;
  const allowedByRole = roles ? roles.includes(user.role) : false;
  const allowedByHr = requireHr ? hrScope.hasHrAccess : false;
  if (allowedByRole || allowedByHr) return <>{children}</>;
  return <Navigate to="/" />;
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("surface overflow-hidden", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/25 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          {description && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
