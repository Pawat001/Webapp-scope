import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  CalendarOff,
  ClipboardCheck,
  FileText,
  ListTree,
  Users,
} from "lucide-react";
import { errorMessage, keys, useAudit, useBundle, usePeriods, useSummaries } from "@/app/queries";
import { useSession } from "@/app/session";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
} from "@/components/common/page";
import { SubmissionStatusBadge, ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, fromNow } from "@/domain/format";
import { computeTotals, formatScore, grandTotal } from "@/domain/scoring";
import type { EvaluationPeriod, SubmissionStatus } from "@/domain/types";
import { SUBMISSION_STATUS } from "@/domain/workflow";
import { getService } from "@/services";

const WAITING: SubmissionStatus[] = ["submitted", "resubmitted", "under_review"];
const DONE: SubmissionStatus[] = ["approved", "rejected"];

function PeriodBanner({ period }: { period: EvaluationPeriod }) {
  const start = new Date(period.startDate).getTime();
  const end = new Date(period.endDate).getTime();
  const elapsed = Math.min(
    100,
    Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)),
  );
  const daysLeft = Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
  return (
    <div className="surface mb-4 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">รอบการประเมินปัจจุบัน</p>
        <p className="truncate text-lg font-semibold">{period.name}</p>
        <p className="text-sm text-muted-foreground">
          {formatDate(period.startDate)} – {formatDate(period.endDate)}
        </p>
      </div>
      <div className="w-full sm:w-64">
        <p className="mb-1.5 text-right text-sm">
          <span className="tabular font-semibold">{daysLeft}</span>{" "}
          <span className="text-muted-foreground">วันก่อนปิดรอบ</span>
        </p>
        <Progress value={elapsed} className="h-1.5" aria-label="ระยะเวลาของรอบที่ผ่านไปแล้ว" />
      </div>
    </div>
  );
}

function RecentActivity() {
  const audit = useAudit(8);
  const { users } = useSession();
  return (
    <SectionCard title="ความเคลื่อนไหวล่าสุด">
      {audit.isLoading ? (
        <div className="p-4">
          <LoadingBlock rows={4} />
        </div>
      ) : audit.data?.length ? (
        <ul className="divide-y">
          {audit.data.map((event) => (
            <li key={event.id} className="px-5 py-3">
              <p className="text-sm">{event.message}</p>
              <p className="text-xs text-muted-foreground">
                {users.find((u) => u.id === event.actorId)?.name ?? "ผู้ใช้"} · {fromNow(event.at)}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Activity} title="ยังไม่มีความเคลื่อนไหว" className="py-8" />
      )}
    </SectionCard>
  );
}

function StaffOverview({ period }: { period: EvaluationPeriod }) {
  const { user, users } = useSession();
  const summaries = useSummaries(period.id);
  if (!user) return null;
  if (summaries.error)
    return (
      <ErrorState
        message={errorMessage(summaries.error)}
        onRetry={() => void summaries.refetch()}
      />
    );
  if (!summaries.data) return <LoadingBlock rows={8} />;

  const staff = users.filter((u) => u.role === "personnel");
  const byUser = new Map(summaries.data.map((s) => [s.user.id, s]));
  const sent = summaries.data.filter((s) => s.submission.status !== "draft");
  const waiting = sent.filter((s) => WAITING.includes(s.submission.status)).length;
  const done = sent.filter((s) => DONE.includes(s.submission.status)).length;
  const approved = summaries.data.filter((s) => s.submission.status === "approved");
  const average = approved.length
    ? approved.reduce((sum, s) => sum + s.approvedTotal, 0) / approved.length
    : null;
  const percent = staff.length ? Math.round((sent.length / staff.length) * 100) : 0;

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface p-4">
          <p className="text-xs font-medium text-muted-foreground">ส่งแบบประเมินแล้ว</p>
          <p className="tabular mt-1 text-2xl font-semibold tracking-tight">
            {sent.length}/{staff.length}{" "}
            <span className="text-sm font-normal text-muted-foreground">คน</span>
          </p>
          <Progress
            value={percent}
            className="mt-2 h-1.5"
            aria-label="สัดส่วนบุคลากรที่ส่งแบบประเมินแล้ว"
          />
        </div>
        <StatCard
          label="รอการตรวจ"
          value={waiting}
          hint="ส่งแล้ว ส่งแก้ไขแล้ว หรือกำลังตรวจ"
          tone="brand"
        />
        <StatCard
          label="ตรวจเสร็จแล้ว"
          value={done}
          hint={`รอบุคลากรแก้ไข ${sent.filter((s) => s.submission.status === "revision_required").length} ฉบับ`}
        />
        <StatCard
          label="คะแนนเฉลี่ยที่อนุมัติ"
          value={average === null ? "—" : formatScore(Math.round(average * 100) / 100)}
          hint={`จาก ${approved.length} ฉบับที่อนุมัติแล้ว`}
        />
      </div>

      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <SectionCard
          title="ภาพรวมบุคลากร"
          description={`${staff.length} คนในรอบนี้`}
          actions={
            <Button variant="outline" size="sm" asChild>
              <Link to="/reviews">
                ไปหน้าตรวจประเมิน <ArrowRight />
              </Link>
            </Button>
          }
        >
          {staff.length === 0 ? (
            <EmptyState icon={Users} title="ยังไม่มีบุคลากรในระบบ" />
          ) : (
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>บุคลากร</TableHead>
                  <TableHead className="w-40">สถานะ</TableHead>
                  <TableHead className="w-24 text-right">รายการ</TableHead>
                  <TableHead className="w-32 text-right">คะแนนที่เสนอ</TableHead>
                  <TableHead className="w-32 text-right">คะแนนที่อนุมัติ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staff.map((person) => {
                  const summary = byUser.get(person.id);
                  const isSent = summary && summary.submission.status !== "draft";
                  return (
                    <TableRow key={person.id}>
                      <TableCell>
                        {isSent ? (
                          <Link
                            to="/reviews/$submissionId"
                            params={{ submissionId: summary.submission.id }}
                            className="font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {person.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{person.name}</span>
                        )}
                        <p className="text-xs text-muted-foreground">{person.department}</p>
                      </TableCell>
                      <TableCell>
                        {summary ? (
                          <SubmissionStatusBadge status={summary.submission.status} />
                        ) : (
                          <ToneBadge tone="neutral">ยังไม่เริ่ม</ToneBadge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{summary?.entryCount ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        {summary ? formatScore(summary.proposedTotal) : "—"}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {summary && DONE.includes(summary.submission.status)
                          ? formatScore(summary.approvedTotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="ทางลัด">
            <div className="flex flex-col gap-2 p-4">
              <Button variant="outline" className="justify-start" asChild>
                <Link to="/reviews">
                  <ClipboardCheck /> ตรวจแบบประเมินที่รออยู่ ({waiting})
                </Link>
              </Button>
              {user.role === "admin" && (
                <>
                  <Button variant="outline" className="justify-start" asChild>
                    <Link to="/criteria">
                      <ListTree /> จัดการเกณฑ์การประเมิน
                    </Link>
                  </Button>
                  <Button variant="outline" className="justify-start" asChild>
                    <Link to="/periods">
                      <FileText /> จัดการรอบและฉบับเกณฑ์
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </SectionCard>
          <RecentActivity />
        </div>
      </div>
    </>
  );
}

function PersonnelOverview({
  period,
  periods,
}: {
  period: EvaluationPeriod | undefined;
  periods: EvaluationPeriod[];
}) {
  const { user } = useSession();
  const userId = user?.id ?? "";
  const mine = useQuery({
    queryKey: keys.mySubmissions(userId),
    queryFn: () => getService().listMySubmissions(userId),
    enabled: Boolean(userId),
  });
  const current = mine.data?.find((s) => s.periodId === period?.id);
  const bundle = useBundle(current?.id);
  if (mine.isLoading || (current && bundle.isLoading)) return <LoadingBlock rows={6} />;

  const data = bundle.data;
  const proposed = data
    ? grandTotal(data.nodes, computeTotals(data.nodes, data.entries, "proposed"))
    : 0;
  const approved = data
    ? grandTotal(data.nodes, computeTotals(data.nodes, data.entries, "approved"))
    : 0;
  const past = (mine.data ?? []).filter((s) => s.periodId !== period?.id);
  const status = current?.status;

  return (
    <div className="space-y-4">
      {period && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface p-4">
            <p className="text-xs font-medium text-muted-foreground">สถานะแบบประเมินของฉัน</p>
            <div className="mt-1.5">
              {status ? (
                <SubmissionStatusBadge status={status} />
              ) : (
                <ToneBadge tone="neutral">ยังไม่เริ่ม</ToneBadge>
              )}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {status
                ? SUBMISSION_STATUS[status].hint
                : "เริ่มกรอกภาระงานได้ทันที ระบบจะบันทึกร่างให้อัตโนมัติ"}
            </p>
          </div>
          <StatCard label="รายการภาระงาน" value={data?.entries.length ?? 0} hint="ที่บันทึกไว้ในรอบนี้" />
          <StatCard label="คะแนนที่เสนอ" value={formatScore(proposed)} tone="brand" />
          <StatCard
            label="คะแนนที่ผู้ตรวจอนุมัติ"
            value={
              data?.entries.some((e) => e.review.decision === "approved")
                ? formatScore(approved)
                : "—"
            }
          />
        </div>
      )}
      <div className="surface flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">
            {!period
              ? "ยังไม่มีรอบการประเมินที่เปิดรับข้อมูล"
              : !status || status === "draft"
                ? "กรอกภาระงานและแนบหลักฐานให้ครบ แล้วกดส่งแบบประเมิน"
                : status === "revision_required"
                  ? "ผู้ตรวจขอให้แก้ไขบางรายการ"
                  : "ดูแบบประเมินและผลการตรวจของท่าน"}
          </p>
          <p className="text-sm text-muted-foreground">แบบฟอร์มสร้างจากเกณฑ์ที่ผู้ดูแลระบบกำหนดสำหรับรอบนี้</p>
        </div>
        {period && (
          <Button asChild>
            <Link to="/my-assessment">
              {!status
                ? "เริ่มกรอกภาระงาน"
                : status === "draft" || status === "revision_required"
                  ? "กรอกภาระงานต่อ"
                  : "เปิดแบบประเมิน"}{" "}
              <ArrowRight />
            </Link>
          </Button>
        )}
      </div>
      {past.length > 0 && (
        <SectionCard title="แบบประเมินรอบก่อนหน้า" description="แสดงตามเกณฑ์ฉบับที่ใช้ในรอบนั้น">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>รอบการประเมิน</TableHead>
                <TableHead className="w-40">สถานะ</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">เปิด</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {past.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">
                    {periods.find((p) => p.id === s.periodId)?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <SubmissionStatusBadge status={s.status} />
                  </TableCell>
                  <TableCell className="py-1.5 text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/my-assessment" search={{ period: s.periodId }}>
                        ดู
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
      )}
    </div>
  );
}

export function DashboardPage() {
  const { user } = useSession();
  const periods = usePeriods();
  if (!user) return null;
  if (periods.error)
    return (
      <ErrorState message={errorMessage(periods.error)} onRetry={() => void periods.refetch()} />
    );
  if (!periods.data) return <LoadingBlock rows={8} />;
  const period = periods.data.find((p) => p.status === "open");

  return (
    <>
      <PageHeader title="ภาพรวม" description={`สวัสดี ${user.name}`} />
      {period && <PeriodBanner period={period} />}
      {user.role === "personnel" ? (
        <PersonnelOverview period={period} periods={periods.data} />
      ) : period ? (
        <StaffOverview period={period} />
      ) : (
        <div className="surface">
          <EmptyState
            icon={CalendarOff}
            title="ยังไม่มีรอบการประเมินที่เปิดอยู่"
            description="เปิดรอบการประเมินเพื่อให้บุคลากรเริ่มกรอกภาระงาน"
            action={
              user.role === "admin" && (
                <Button asChild>
                  <Link to="/periods">จัดการรอบการประเมิน</Link>
                </Button>
              )
            }
          />
        </div>
      )}
    </>
  );
}
