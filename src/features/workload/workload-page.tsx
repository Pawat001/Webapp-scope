import { useQuery } from "@tanstack/react-query";
import { CalendarOff, ChevronDown, ChevronRight, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, keys, usePeriods, usePersonnelWorkloadView } from "@/app/queries";
import { useSession } from "@/app/session";
import { AttachmentPreviewDialog } from "@/components/common/attachment-preview";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SaveIndicator,
  StatCard,
} from "@/components/common/page";
import { SubmissionStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate, formatDateTime } from "@/domain/format";
import type { Attachment, Id } from "@/domain/types";
import { validateWorkloadEntry } from "@/domain/validation";
import { canCreateEntryInSubmission, canPersonnelEdit, SUBMISSION_STATUS } from "@/domain/workflow";
import { getService, ServiceError } from "@/services";
import { CriterionSection } from "./criterion-section";
import { entryTitle, groupByNode, visibleRows } from "./entry-helpers";
import { useEntryEditor } from "./use-entry-editor";

interface Props {
  periodParam: Id | undefined;
  onPeriodChange: (id: Id) => void;
}

export function WorkloadPage({ periodParam, onPeriodChange }: Props) {
  const { user } = useSession();
  const periods = usePeriods();
  const userId = user?.id ?? "";
  const mine = useQuery({
    queryKey: keys.mySubmissions(userId),
    queryFn: () => getService().listMySubmissions(userId),
    enabled: Boolean(userId),
  });
  const selectable = (periods.data ?? []).filter(
    (p) => p.status === "open" || mine.data?.some((s) => s.periodId === p.id),
  );
  const periodId =
    selectable.find((p) => p.id === periodParam)?.id ??
    selectable.find((p) => p.status === "open")?.id ??
    selectable[0]?.id;

  const submission = useQuery({
    queryKey: ["submission-for", userId, periodId ?? "none"],
    queryFn: () => getService().getOrCreateSubmission(userId, periodId ?? ""),
    enabled: Boolean(userId) && Boolean(periodId) && mine.isSuccess,
  });
  const workloadQuery = usePersonnelWorkloadView(submission.data?.id);
  const workload = workloadQuery.data;
  const editor = useEntryEditor(submission.data?.id);

  const [collapsed, setCollapsed] = useState<Set<Id>>(new Set());
  const [openEntryId, setOpenEntryId] = useState<Id | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [sending, setSending] = useState(false);

  const model = useMemo(() => {
    if (!workload) return null;
    const rows = visibleRows(workload.nodes, workload.entries);
    const groups: Array<{ root: (typeof rows)[number]; rows: Array<(typeof rows)[number]> }> = [];
    for (const row of rows) {
      if (row.depth === 0) groups.push({ root: row, rows: [row] });
      else groups[groups.length - 1]?.rows.push(row);
    }
    const byNode = groupByNode(workload.entries);
    const nodeById = new Map(workload.nodes.map((n) => [n.id, n]));
    const incomplete = workload.entries.filter((e) => {
      const node = nodeById.get(e.nodeId);
      return node ? validateWorkloadEntry(node, e).count > 0 : false;
    });
    const names = new Map<string, string>();
    for (const [nodeId, list] of byNode) {
      const node = nodeById.get(nodeId);
      if (node) list.forEach((e, i) => names.set(e.id, entryTitle(node, e, i)));
    }
    return { groups, byNode, incomplete, names };
  }, [workload]);

  if (periods.isLoading || mine.isLoading) return <LoadingBlock rows={8} />;
  if (!periodId) {
    return (
      <>
        <PageHeader title="แบบประเมินของฉัน" />
        <div className="surface">
          <EmptyState
            icon={CalendarOff}
            title="ยังไม่มีรอบการประเมินที่เปิดรับข้อมูล"
            description="เมื่อผู้ดูแลระบบเปิดรอบการประเมิน แบบฟอร์มภาระงานจะแสดงที่หน้านี้"
          />
        </div>
      </>
    );
  }
  const failure = submission.error ?? workloadQuery.error;
  if (failure) {
    if (failure instanceof ServiceError && failure.code === "FORBIDDEN") {
      return (
        <>
          <PageHeader title="แบบประเมินของฉัน" />
          <div className="surface">
            <EmptyState
              icon={CalendarOff}
              title="ท่านไม่อยู่ในกลุ่มผู้มีสิทธิ์ประเมินของรอบนี้"
              description={failure.message}
            />
          </div>
        </>
      );
    }
    return (
      <ErrorState
        message={errorMessage(failure)}
        onRetry={() => {
          void submission.refetch();
          void workloadQuery.refetch();
        }}
      />
    );
  }
  if (!workload || !model) return <LoadingBlock rows={10} />;

  const { status } = workload.submission;
  const editable = canPersonnelEdit(status) && workload.period.status === "open";
  const total = workload.entries.length;
  const complete = total - model.incomplete.length;
  const percent = total === 0 ? 0 : Math.round((complete / total) * 100);
  const corrections = workload.revisionRequests;
  const correctionEntryIds = new Set(corrections.map((request) => request.entryId));
  const editableEntryIds = new Set(
    workload.entries
      .filter((entry) => editable && (status === "draft" || correctionEntryIds.has(entry.id)))
      .map((entry) => entry.id),
  );
  const allowAdd = editable && canCreateEntryInSubmission(status);

  const goTo = (entryId: Id) => {
    const entry = workload.entries.find((e) => e.id === entryId);
    if (!entry) return;
    setCollapsed(new Set());
    setOpenEntryId(entryId);
    requestAnimationFrame(() =>
      document
        .getElementById(`criterion-${entry.nodeId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const send = async () => {
    if (!(await editor.flush())) return;
    if (total === 0) {
      toast.error("กรุณาเพิ่มรายการภาระงานอย่างน้อย 1 รายการก่อนส่ง");
      return;
    }
    const first = model.incomplete[0];
    if (first) {
      setShowErrors(true);
      goTo(first.id);
      toast.error(`ยังมี ${model.incomplete.length} รายการที่กรอกข้อมูลไม่ครบ กรุณาตรวจสอบช่องที่มีข้อความสีแดง`);
      return;
    }
    setConfirm({
      title: status === "revision_required" ? "ส่งแบบประเมินฉบับแก้ไข?" : "ส่งแบบประเมิน?",
      description: `ท่านกำลังส่งข้อมูลภาระงาน ${total} รายการ หลังส่งแล้วจะแก้ไขไม่ได้จนกว่าผู้ตรวจจะส่งกลับมาให้แก้ไข`,
      confirmLabel: "ส่งแบบประเมิน",
      onConfirm: () => {
        setSending(true);
        void editor
          .guarded(() => getService().submitSubmission(workload.submission.id))
          .then((result) => {
            setSending(false);
            if (!result) return;
            toast.success("ส่งแบบประเมินเรียบร้อยแล้ว");
            setOpenEntryId(null);
            void workloadQuery.refetch();
            void mine.refetch();
          });
      },
    });
  };

  return (
    <>
      <PageHeader
        title="แบบประเมินของฉัน"
        description={`${workload.period.name} · ${formatDate(workload.period.startDate)} – ${formatDate(workload.period.endDate)} · ${workload.version.name}`}
        actions={
          <>
            {editable && <SaveIndicator state={editor.saveState} />}
            {selectable.length > 1 && (
              <Select
                value={periodId}
                onValueChange={(id) => {
                  void editor.flush();
                  setOpenEntryId(null);
                  onPeriodChange(id);
                }}
              >
                <SelectTrigger className="w-60" aria-label="รอบการประเมิน">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectable.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {editable && (
              <Button onClick={() => void send()} disabled={sending}>
                <Send /> {status === "revision_required" ? "ส่งฉบับแก้ไข" : "ส่งแบบประเมิน"}
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface p-4">
          <p className="text-xs font-medium text-muted-foreground">สถานะ</p>
          <div className="mt-1.5">
            <SubmissionStatusBadge status={status} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {workload.period.status === "closed"
              ? "รอบการประเมินนี้ปิดแล้ว"
              : SUBMISSION_STATUS[status].hint}
          </p>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-medium text-muted-foreground">ความครบถ้วนของข้อมูล</p>
          <p className="tabular mt-1 text-2xl font-semibold tracking-tight">
            {complete}/{total}{" "}
            <span className="text-sm font-normal text-muted-foreground">รายการ</span>
          </p>
          <Progress value={percent} className="mt-2 h-1.5" aria-label="ความครบถ้วนของข้อมูล" />
        </div>
        <StatCard
          label="วันที่ส่งข้อมูล"
          value={
            workload.submission.submittedAt ? formatDateTime(workload.submission.submittedAt) : "—"
          }
          hint="บันทึกข้อมูลภาระงานและหลักฐานตามข้อเท็จจริง"
        />
      </div>

      {status === "revision_required" && corrections.length > 0 && (
        <div
          role="note"
          className="mb-4 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"
        >
          <p className="font-medium">ผู้ตรวจขอให้แก้ไข {corrections.length} รายการ</p>
          <ul className="mt-1 space-y-0.5">
            {corrections.map((request) => (
              <li key={request.entryId}>
                <button
                  type="button"
                  className="text-left underline underline-offset-2"
                  onClick={() => goTo(request.entryId)}
                >
                  {model.names.get(request.entryId)}
                </button>
                {request.reason && <span> — {request.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-4">
        {model.groups.map(({ root, rows }) => {
          const open = !collapsed.has(root.node.id);
          const count = rows.reduce(
            (sum, r) => sum + (model.byNode.get(r.node.id)?.length ?? 0),
            0,
          );
          return (
            <section
              key={root.node.id}
              className="surface overflow-hidden"
              aria-labelledby={`cat-${root.node.id}`}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setCollapsed((current) => {
                    const next = new Set(current);
                    if (!next.delete(root.node.id)) next.add(root.node.id);
                    return next;
                  })
                }
                className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-muted/50"
              >
                {open ? (
                  <ChevronDown className="size-4 shrink-0" aria-hidden />
                ) : (
                  <ChevronRight className="size-4 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <h2 id={`cat-${root.node.id}`} className="truncate text-base font-semibold">
                    <span className="tabular mr-2 text-primary">{root.number}</span>
                    {root.node.title}
                  </h2>
                  <span className="block text-xs text-muted-foreground">{count} รายการ</span>
                </span>
              </button>
              {open && (
                <div className="border-t">
                  {rows
                    .filter((r) => r.depth > 0 || r.node.acceptsEntries)
                    .map((row) => (
                      <CriterionSection
                        key={row.node.id}
                        node={row.node}
                        number={row.number}
                        depth={row.depth}
                        entries={model.byNode.get(row.node.id) ?? []}
                        editableEntryIds={editableEntryIds}
                        allowAdd={allowAdd}
                        evidenceAssessments={workload.evidenceAssessments}
                        showErrors={showErrors}
                        openEntryId={openEntryId}
                        editor={editor}
                        onOpenEntry={setOpenEntryId}
                        onPreview={setPreview}
                        onDeleteEntry={(entry, title) =>
                          setConfirm({
                            title: "ลบรายการนี้?",
                            description: `“${title}” จะถูกนำออกจากแบบฟอร์ม แต่ข้อมูลและไฟล์แนบเดิมยังคงเก็บไว้ในประวัติ`,
                            confirmLabel: "ลบ",
                            destructive: true,
                            onConfirm: () => void editor.deleteEntry(entry.id),
                          })
                        }
                      />
                    ))}
                </div>
              )}
            </section>
          );
        })}
        {model.groups.length === 0 && (
          <div className="surface">
            <EmptyState
              icon={CalendarOff}
              title="เกณฑ์ฉบับนี้ยังไม่มีหัวข้อ"
              description="กรุณาติดต่อผู้ดูแลระบบ"
            />
          </div>
        )}
      </div>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <AttachmentPreviewDialog attachment={preview} onClose={() => setPreview(null)} />
    </>
  );
}
