import { Link } from "@tanstack/react-router";
import { ClipboardCheck, Search } from "lucide-react";
import { errorMessage, usePeriods, useSummaries } from "@/app/queries";
import { EmptyState, ErrorState, LoadingBlock, PageHeader } from "@/components/common/page";
import { SubmissionStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/domain/format";
import { formatScore } from "@/domain/scoring";
import type { SubmissionStatus } from "@/domain/types";
import { SUBMISSION_STATUS } from "@/domain/workflow";

export interface ReviewListSearch {
  period?: string | undefined;
  status?: string | undefined;
  q?: string | undefined;
}

const WAITING: SubmissionStatus[] = ["submitted", "resubmitted", "under_review"];
const ORDER: SubmissionStatus[] = ["resubmitted", "submitted", "under_review", "revision_required", "approved", "rejected", "draft"];

export function ReviewListPage({ search, onSearch }: { search: ReviewListSearch; onSearch: (patch: ReviewListSearch) => void }) {
  const periods = usePeriods();
  const periodId = periods.data?.find((p) => p.id === search.period)?.id ?? periods.data?.find((p) => p.status === "open")?.id ?? periods.data?.[0]?.id;
  const summaries = useSummaries(periodId);
  const status = search.status ?? "waiting";
  const term = (search.q ?? "").trim().toLowerCase();

  if (periods.isLoading) return <LoadingBlock rows={8} />;
  const failure = periods.error ?? summaries.error;
  if (failure) return <ErrorState message={errorMessage(failure)} onRetry={() => void summaries.refetch()} />;

  const all = (summaries.data ?? []).filter((s) => s.submission.status !== "draft");
  const rows = all
    .filter((s) => (status === "all" ? true : status === "waiting" ? WAITING.includes(s.submission.status) : s.submission.status === status))
    .filter((s) => term === "" || s.user.name.toLowerCase().includes(term) || s.user.department.toLowerCase().includes(term))
    .sort((a, b) => ORDER.indexOf(a.submission.status) - ORDER.indexOf(b.submission.status) || a.user.name.localeCompare(b.user.name, "th"));

  return (
    <>
      <PageHeader title="ตรวจประเมิน" description="ตรวจข้อมูลภาระงาน หลักฐาน และคะแนนที่บุคลากรส่งมา คะแนนที่บุคลากรเสนอจะถูกเก็บไว้แยกจากคะแนนที่ผู้ตรวจอนุมัติเสมอ" />
      <section className="surface overflow-hidden" aria-label="รายการแบบประเมิน">
        <div className="flex flex-col gap-3 border-b p-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" value={search.q ?? ""} onChange={(e) => onSearch({ q: e.target.value || undefined })} placeholder="ค้นหาชื่อหรือหน่วยงาน" aria-label="ค้นหาบุคลากร" className="pl-9" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={periodId ?? ""} onValueChange={(period) => onSearch({ period })}>
              <SelectTrigger className="w-60" aria-label="รอบการประเมิน"><SelectValue placeholder="รอบการประเมิน" /></SelectTrigger>
              <SelectContent>{periods.data?.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={status} onValueChange={(value) => onSearch({ status: value === "waiting" ? undefined : value })}>
              <SelectTrigger className="w-48" aria-label="กรองตามสถานะ"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="waiting">รอการตรวจ</SelectItem>
                <SelectItem value="all">ทุกสถานะ</SelectItem>
                {ORDER.filter((s) => s !== "draft").map((s) => <SelectItem key={s} value={s}>{SUBMISSION_STATUS[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        {summaries.isLoading ? (
          <div className="p-4"><LoadingBlock /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={all.length === 0 ? "ยังไม่มีแบบประเมินที่ส่งเข้ามาในรอบนี้" : status === "waiting" && term === "" ? "ไม่มีแบบประเมินที่รอการตรวจ" : "ไม่พบแบบประเมินที่ตรงกับเงื่อนไข"}
            description={all.length > 0 ? "ลองเปลี่ยนตัวกรองเพื่อดูแบบประเมินในสถานะอื่น" : undefined}
            action={all.length > 0 && <Button variant="outline" onClick={() => onSearch({ status: "all", q: undefined })}>ดูทุกสถานะ</Button>}
          />
        ) : (
          <Table className="min-w-[900px]">
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>บุคลากร</TableHead>
                <TableHead className="w-40">สถานะ</TableHead>
                <TableHead className="w-28 text-right">รายการ</TableHead>
                <TableHead className="w-28 text-right">รอตรวจ</TableHead>
                <TableHead className="w-32 text-right">คะแนนที่เสนอ</TableHead>
                <TableHead className="w-32 text-right">คะแนนที่อนุมัติ</TableHead>
                <TableHead className="w-48">ส่งเมื่อ</TableHead>
                <TableHead className="w-24"><span className="sr-only">เปิด</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ submission, user, entryCount, pendingEntries, proposedTotal, approvedTotal }) => (
                <TableRow key={submission.id}>
                  <TableCell>
                    <Link to="/reviews/$submissionId" params={{ submissionId: submission.id }} className="font-medium text-primary underline-offset-2 hover:underline">{user.name}</Link>
                    <p className="text-xs text-muted-foreground">{user.department}</p>
                  </TableCell>
                  <TableCell><SubmissionStatusBadge status={submission.status} /></TableCell>
                  <TableCell className="text-right">{entryCount}</TableCell>
                  <TableCell className="text-right">{pendingEntries || "—"}</TableCell>
                  <TableCell className="text-right font-medium">{formatScore(proposedTotal)}</TableCell>
                  <TableCell className="text-right font-medium">{pendingEntries === entryCount ? "—" : formatScore(approvedTotal)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(submission.submittedAt)}</TableCell>
                  <TableCell className="py-1.5 text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/reviews/$submissionId" params={{ submissionId: submission.id }}>{WAITING.includes(submission.status) ? "ตรวจ" : "ดู"}</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </>
  );
}
