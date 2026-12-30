import { useMemo } from "react";
import { Building2, ClipboardList, Users } from "lucide-react";
import { EmptyState, SectionCard, StatCard } from "@/components/common/page";
import { SubmissionStatusBadge, ToneBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/domain/format";
import type { HrDashboardCounts, HrDashboardPersonnelRow, HrRosterAvailability } from "@/services";

export function RosterUnavailableNotice({
  title,
  availability,
}: {
  title: string;
  availability: Exclude<HrRosterAvailability, "confirmed">;
}) {
  return (
    <SectionCard title={title}>
      <div className="p-5">
        <EmptyState
          icon={ClipboardList}
          title={
            availability === "missing"
              ? "รอบการประเมินนี้ยังไม่มีรายชื่อผู้มีสิทธิ์ประเมิน (Period Roster)"
              : "รายชื่อผู้มีสิทธิ์ประเมินยังเป็นฉบับร่าง"
          }
          description={
            availability === "missing"
              ? "รอบการประเมินนี้ไม่มีรายชื่อผู้มีสิทธิ์ประเมิน (Period Roster) ที่ยืนยันแล้ว จึงไม่แสดงสถิติติดตาม"
              : "รายชื่อผู้มีสิทธิ์ประเมินของรอบนี้ยังเป็นฉบับร่าง รอผู้ดูแลระบบยืนยันก่อนแสดงข้อมูลติดตาม"
          }
        />
      </div>
    </SectionCard>
  );
}

export function MonitoringStatsGrid({ counts }: { counts: HrDashboardCounts }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <StatCard
        label="ผู้มีสิทธิ์ประเมิน"
        value={counts.eligibleCount}
        hint={`ส่งแล้ว ${counts.submittedRatePercent}%`}
      />
      <StatCard label="ยังไม่ส่ง" value={counts.notYetSubmittedCount} hint="ยังไม่เริ่มกรอกหรือฉบับร่าง" />
      <StatCard label="ส่งแล้ว / กำลังตรวจ" value={counts.submittedOrUnderReviewCount} />
      <StatCard label="ขอแก้ไข / ส่งแก้ไขแล้ว" value={counts.revisionOrResubmittedCount} />
      <StatCard label="อนุมัติ / ไม่อนุมัติ" value={counts.approvedOrRejectedCount} />
    </div>
  );
}

export function BranchProgressSection({
  rows,
  rosterConfirmedAt,
}: {
  rows: ReadonlyArray<HrDashboardPersonnelRow>;
  rosterConfirmedAt: string | null;
}) {
  const branchSummary = useMemo(() => {
    const map = new Map<string, { branchName: string; total: number; submitted: number }>();
    for (const row of rows) {
      const key = row.branchId ?? "__none__";
      const existing = map.get(key) ?? {
        branchName: row.branchName ?? "ไม่ระบุสาขา",
        total: 0,
        submitted: 0,
      };
      existing.total += 1;
      if (row.progressStatus !== "not_submitted" && row.progressStatus !== "draft") {
        existing.submitted += 1;
      }
      map.set(key, existing);
    }
    return [...map.values()];
  }, [rows]);

  if (branchSummary.length === 0) return null;

  return (
    <SectionCard
      title="ความคืบหน้ารายสาขา/ภาควิชา"
      description={
        rosterConfirmedAt ? `อ้างอิงรายชื่อที่ยืนยันเมื่อ ${formatDate(rosterConfirmedAt)}` : undefined
      }
    >
      <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {branchSummary.map((branch) => {
          const pct = branch.total === 0 ? 0 : Math.round((branch.submitted / branch.total) * 100);
          return (
            <div key={branch.branchName} className="space-y-2 rounded-md border p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Building2 className="size-4 text-primary" aria-hidden />
                  {branch.branchName}
                </span>
                <Badge variant="outline">
                  {branch.submitted}/{branch.total}
                </Badge>
              </div>
              <Progress value={pct} className="h-1.5" aria-label={branch.branchName} />
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

export function PersonnelProgressTable({
  title,
  rows,
}: {
  title: string;
  rows: ReadonlyArray<HrDashboardPersonnelRow>;
}) {
  return (
    <SectionCard title={title} description="แสดงเฉพาะผู้มีสิทธิ์ที่รวมอยู่ใน Period Roster ที่ยืนยันแล้ว">
      {rows.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={Users}
            title="ไม่พบรายชื่อบุคลากรตามตัวกรองที่เลือก"
            description="ลองเปลี่ยนตัวกรองสาขาหรือกลุ่มบุคลากร"
          />
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>รหัสบุคลากร</TableHead>
              <TableHead>ชื่อ-นามสกุล</TableHead>
              <TableHead>สาขา/ภาควิชา</TableHead>
              <TableHead>สถานะการส่ง</TableHead>
              <TableHead>อัปเดตล่าสุด</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.userId}>
                <TableCell className="font-mono text-xs">{row.employeeId}</TableCell>
                <TableCell className="font-medium">{row.fullName}</TableCell>
                <TableCell className="text-muted-foreground">{row.branchName ?? "-"}</TableCell>
                <TableCell>
                  {row.progressStatus === "not_submitted" ? (
                    <ToneBadge tone="neutral">ยังไม่เริ่มกรอก</ToneBadge>
                  ) : (
                    <SubmissionStatusBadge status={row.progressStatus} />
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {row.updatedAt ? formatDateTime(row.updatedAt) : "-"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}
