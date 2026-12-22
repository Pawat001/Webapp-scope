import { useQuery } from "@tanstack/react-query";
import { CalendarOff, ChevronDown, ChevronRight, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, keys, useBundle, usePeriods } from "@/app/queries";
import { useSession } from "@/app/session";
import { AttachmentPreviewDialog } from "@/components/common/attachment-preview";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { EmptyState, ErrorState, LoadingBlock, PageHeader, SaveIndicator, SectionCard, StatCard } from "@/components/common/page";
import { SubmissionStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDate, formatDateTime } from "@/domain/format";
import { computeTotals, formatScore, grandTotal } from "@/domain/scoring";
import type { FlatNode } from "@/domain/tree";
import type { Attachment, Id } from "@/domain/types";
import { validateEntry } from "@/domain/validation";
import { canPersonnelEdit, SUBMISSION_STATUS } from "@/domain/workflow";
import { HistoryTimeline } from "@/features/review/history-timeline";
import { getService } from "@/services";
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
  const mine = useQuery({ queryKey: keys.mySubmissions(userId), queryFn: () => getService().listMySubmissions(userId), enabled: Boolean(userId) });
  const selectable = (periods.data ?? []).filter((p) => p.status === "open" || mine.data?.some((s) => s.periodId === p.id));
  const periodId = selectable.find((p) => p.id === periodParam)?.id ?? selectable.find((p) => p.status === "open")?.id ?? selectable[0]?.id;

  const submission = useQuery({
    queryKey: ["submission-for", userId, periodId ?? "none"],
    queryFn: () => getService().getOrCreateSubmission(userId, periodId ?? ""),
    enabled: Boolean(userId) && Boolean(periodId) && mine.isSuccess,
  });
  const bundleQuery = useBundle(submission.data?.id);
  const bundle = bundleQuery.data;
  const editor = useEntryEditor(submission.data?.id);

  const [collapsed, setCollapsed] = useState<Set<Id>>(new Set());
  const [openEntryId, setOpenEntryId] = useState<Id | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [sending, setSending] = useState(false);

  const model = useMemo(() => {
    if (!bundle) return null;
    const rows = visibleRows(bundle.nodes, bundle.entries);
    const groups: { root: FlatNode; rows: FlatNode[] }[] = [];
    for (const row of rows) {
      if (row.depth === 0) groups.push({ root: row, rows: [row] });
      else groups[groups.length - 1]?.rows.push(row);
    }
    const byNode = groupByNode(bundle.entries);
    const nodeById = new Map(bundle.nodes.map((n) => [n.id, n]));
    const proposed = computeTotals(bundle.nodes, bundle.entries, "proposed");
    const approved = computeTotals(bundle.nodes, bundle.entries, "approved");
    const incomplete = bundle.entries.filter((e) => {
      const node = nodeById.get(e.nodeId);
      return node ? validateEntry(node, e).count > 0 : false;
    });
    const names = new Map<string, string>();
    for (const [nodeId, list] of byNode) {
      const node = nodeById.get(nodeId);
      if (node) list.forEach((e, i) => names.set(e.id, entryTitle(node, e, i)));
    }
    return { groups, byNode, proposed, approved, incomplete, names, nodeById };
  }, [bundle]);

  if (periods.isLoading || mine.isLoading) return <LoadingBlock rows={8} />;
  if (!periodId) {
    return (
      <>
        <PageHeader title="แบบประเมินของฉัน" />
        <div className="surface">
          <EmptyState icon={CalendarOff} title="ยังไม่มีรอบการประเมินที่เปิดรับข้อมูล" description="เมื่อผู้ดูแลระบบเปิดรอบการประเมิน แบบฟอร์มภาระงานจะแสดงที่หน้านี้" />
        </div>
      </>
    );
  }
  const failure = submission.error ?? bundleQuery.error;
  if (failure) return <ErrorState message={errorMessage(failure)} onRetry={() => { void submission.refetch(); void bundleQuery.refetch(); }} />;
  if (!bundle || !model) return <LoadingBlock rows={10} />;

  const { status } = bundle.submission;
  const editable = canPersonnelEdit(status) && bundle.period.status === "open";
  const total = bundle.entries.length;
  const complete = total - model.incomplete.length;
  const percent = total === 0 ? 0 : Math.round((complete / total) * 100);
  const corrections = bundle.entries.filter((e) => e.review.decision === "revision");
  const decided = status === "approved" || status === "rejected";

  const goTo = (entryId: Id) => {
    const entry = bundle.entries.find((e) => e.id === entryId);
    if (!entry) return;
    setCollapsed(new Set());
    setOpenEntryId(entryId);
    requestAnimationFrame(() => document.getElementById(`criterion-${entry.nodeId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
      description: `ท่านกำลังส่งภาระงาน ${total} รายการ คะแนนที่เสนอรวม ${formatScore(grandTotal(bundle.nodes, model.proposed))} คะแนน หลังส่งแล้วจะแก้ไขไม่ได้จนกว่าผู้ตรวจจะส่งกลับมาให้แก้ไข`,
      confirmLabel: "ส่งแบบประเมิน",
      onConfirm: () => {
        setSending(true);
        void editor
          .guarded(() => getService().submitSubmission(bundle.submission.id))
          .then((result) => {
            setSending(false);
            if (!result) return;
            toast.success("ส่งแบบประเมินเรียบร้อยแล้ว");
            setOpenEntryId(null);
            void bundleQuery.refetch();
            void mine.refetch();
          });
      },
    });
  };

  return (
    <>
      <PageHeader
        title="แบบประเมินของฉัน"
        description={`${bundle.period.name} · ${formatDate(bundle.period.startDate)} – ${formatDate(bundle.period.endDate)} · ${bundle.version.name}`}
        actions={
          <>
            {editable && <SaveIndicator state={editor.saveState} />}
            {selectable.length > 1 && (
              <Select value={periodId} onValueChange={(id) => { void editor.flush(); setOpenEntryId(null); onPeriodChange(id); }}>
                <SelectTrigger className="w-60" aria-label="รอบการประเมิน"><SelectValue /></SelectTrigger>
                <SelectContent>{selectable.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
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
          <div className="mt-1.5"><SubmissionStatusBadge status={status} /></div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {bundle.period.status === "closed" && !decided ? "รอบการประเมินนี้ปิดแล้ว" : SUBMISSION_STATUS[status].hint}
          </p>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-medium text-muted-foreground">ความครบถ้วนของข้อมูล</p>
          <p className="tabular mt-1 text-2xl font-semibold tracking-tight">{complete}/{total} <span className="text-sm font-normal text-muted-foreground">รายการ</span></p>
          <Progress value={percent} className="mt-2 h-1.5" aria-label="ความครบถ้วนของข้อมูล" />
        </div>
        <StatCard label="คะแนนที่เสนอ" value={formatScore(grandTotal(bundle.nodes, model.proposed))} hint="รวมตามเพดานคะแนนของแต่ละหมวด" tone="brand" />
        <StatCard label="คะแนนที่ผู้ตรวจอนุมัติ" value={bundle.entries.some((e) => e.review.decision === "approved") ? formatScore(grandTotal(bundle.nodes, model.approved)) : "—"} hint={bundle.submission.submittedAt ? `ส่งเมื่อ ${formatDateTime(bundle.submission.submittedAt)}` : "ยังไม่ได้ส่ง"} />
      </div>

      {status === "revision_required" && corrections.length > 0 && (
        <div role="note" className="mb-4 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <p className="font-medium">ผู้ตรวจขอให้แก้ไข {corrections.length} รายการ</p>
          <ul className="mt-1 space-y-0.5">
            {corrections.map((e) => (
              <li key={e.id}>
                <button type="button" className="text-left underline underline-offset-2" onClick={() => goTo(e.id)}>{model.names.get(e.id)}</button>
                {e.review.comment && <span> — {e.review.comment}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-4">
        {model.groups.map(({ root, rows }) => {
          const open = !collapsed.has(root.node.id);
          const count = rows.reduce((sum, r) => sum + (model.byNode.get(r.node.id)?.length ?? 0), 0);
          return (
            <section key={root.node.id} className="surface overflow-hidden" aria-labelledby={`cat-${root.node.id}`}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setCollapsed((current) => { const next = new Set(current); if (!next.delete(root.node.id)) next.add(root.node.id); return next; })}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-muted/50"
              >
                {open ? <ChevronDown className="size-4 shrink-0" aria-hidden /> : <ChevronRight className="size-4 shrink-0" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <h2 id={`cat-${root.node.id}`} className="truncate text-base font-semibold">
                    <span className="tabular mr-2 text-primary">{root.number}</span>{root.node.title}
                  </h2>
                  <span className="block text-xs text-muted-foreground">
                    {count} รายการ{root.node.scoring.cap !== null ? ` · คะแนนรวมไม่เกิน ${root.node.scoring.cap}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="tabular block text-lg font-semibold">{formatScore(model.proposed.get(root.node.id) ?? 0)}</span>
                  <span className="block text-xs text-muted-foreground">คะแนน</span>
                </span>
              </button>
              {open && (
                <div className="border-t">
                  {rows.filter((r) => r.depth > 0 || r.node.acceptsEntries).map((row) => (
                    <CriterionSection
                      key={row.node.id}
                      node={row.node}
                      number={row.number}
                      depth={row.depth}
                      entries={model.byNode.get(row.node.id) ?? []}
                      total={model.proposed.get(row.node.id) ?? 0}
                      editable={editable}
                      showErrors={showErrors}
                      openEntryId={openEntryId}
                      editor={editor}
                      onOpenEntry={setOpenEntryId}
                      onPreview={setPreview}
                      onDeleteEntry={(entry, title) =>
                        setConfirm({
                          title: "ลบรายการนี้?",
                          description: `“${title}” พร้อมไฟล์แนบทั้งหมดจะถูกลบ ไม่สามารถกู้คืนได้`,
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
          <div className="surface"><EmptyState icon={CalendarOff} title="เกณฑ์ฉบับนี้ยังไม่มีหัวข้อ" description="กรุณาติดต่อผู้ดูแลระบบ" /></div>
        )}
        {bundle.history.length > 0 && (
          <SectionCard title="ประวัติการส่งและการตรวจ">
            <HistoryTimeline events={bundle.history} entryNames={model.names} />
          </SectionCard>
        )}
      </div>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <AttachmentPreviewDialog attachment={preview} onClose={() => setPreview(null)} />
    </>
  );
}
