import type { ReactNode } from "react";
import type { EntryDecision, SubmissionStatus } from "@/domain/types";
import { ENTRY_DECISION, SUBMISSION_STATUS, type Tone } from "@/domain/workflow";
import { cn } from "@/lib/utils";

const TONES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  info: "bg-info-soft text-info border-info/20",
  warning: "bg-warning-soft text-warning border-warning/25",
  success: "bg-success-soft text-success border-success/20",
  danger: "bg-danger-soft text-destructive border-destructive/20",
  brand: "bg-primary-soft text-accent-foreground border-primary/20",
};

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const meta = SUBMISSION_STATUS[status];
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
}

export function DecisionBadge({ decision }: { decision: EntryDecision }) {
  const meta = ENTRY_DECISION[decision];
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
}
