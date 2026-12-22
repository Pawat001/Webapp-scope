import { History } from "lucide-react";
import { useSession } from "@/app/session";
import { EmptyState } from "@/components/common/page";
import { formatDateTime } from "@/domain/format";
import { formatScore } from "@/domain/scoring";
import type { ReviewEvent } from "@/domain/types";
import { ENTRY_DECISION, SUBMISSION_STATUS } from "@/domain/workflow";

function describe(event: ReviewEvent, entryName: string | null): string {
  const target = entryName ? ` “${entryName}”` : "";
  switch (event.kind) {
    case "status":
      return `เปลี่ยนสถานะเป็น “${event.toStatus ? SUBMISSION_STATUS[event.toStatus].label : "—"}”`;
    case "entry_decision":
      return `ตรวจรายการ${target}: ${event.decision ? ENTRY_DECISION[event.decision].label : "—"}`;
    case "score_adjusted":
      return `ปรับคะแนนรายการ${target} จาก ${formatScore(event.previousScore ?? 0)} เป็น ${formatScore(event.newScore ?? 0)}`;
    case "comment":
      return "แสดงความเห็น";
  }
}

/** Full, append-only record of what happened to an assessment. Newest first. */
export function HistoryTimeline({ events, entryNames }: { events: ReviewEvent[]; entryNames: Map<string, string> }) {
  const { users } = useSession();
  if (events.length === 0) return <EmptyState icon={History} title="ยังไม่มีประวัติ" className="py-8" />;
  return (
    <ol className="space-y-4 px-5 py-4">
      {[...events].reverse().map((event) => (
        <li key={event.id} className="relative border-l-2 border-border pl-4">
          <span className="absolute -left-[5px] top-1.5 size-2 rounded-full bg-primary" aria-hidden />
          <p className="text-sm font-medium">{describe(event, event.entryId ? (entryNames.get(event.entryId) ?? null) : null)}</p>
          {event.comment && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">“{event.comment}”</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {users.find((u) => u.id === event.actorId)?.name ?? "ผู้ใช้"} · {formatDateTime(event.at)}
          </p>
        </li>
      ))}
    </ol>
  );
}
