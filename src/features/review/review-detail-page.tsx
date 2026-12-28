import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Play,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { errorMessage, keys, useAction, useBundle } from "@/app/queries";
import { AttachmentPreviewDialog } from "@/components/common/attachment-preview";
import { FormField } from "@/components/common/form-field";
import {
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
} from "@/components/common/page";
import { DecisionBadge, SubmissionStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/domain/format";
import { computeTotals, formatScore, grandTotal } from "@/domain/scoring";
import type { Attachment, Id } from "@/domain/types";
import { allowedReviewActions, canReviewEntries, type ReviewAction } from "@/domain/workflow";
import { CriterionGuide } from "@/features/workload/criterion-guide";
import { EntryDetails } from "@/features/workload/entry-details";
import { entryTitle, groupByNode, visibleRows } from "@/features/workload/entry-helpers";
import { cn } from "@/lib/utils";
import { getService, type EntryReviewInput } from "@/services";
import { EntryReviewPanel } from "./entry-review-panel";
import { HistoryTimeline } from "./history-timeline";
import { EvidenceReviewPanel } from "./evidence-review-panel";
import { EmployeeProfileDialog } from "@/features/profile/employee-profile-dialog";

const ACTION_TEXT: Record<
  Exclude<ReviewAction, "start">,
  { title: string; description: string; label: string; commentLabel: string; required: boolean }
> = {
  request_revision: {
    title: "ส่งกลับให้แก้ไข",
    description: "บุคลากรจะแก้ไขรายการที่ท่านทำเครื่องหมาย “ให้แก้ไข” แล้วส่งกลับมาอีกครั้ง",
    label: "ส่งกลับให้แก้ไข",
    commentLabel: "ข้อความถึงบุคลากร",
    required: false,
  },
  approve: {
    title: "อนุมัติแบบประเมิน",
    description: "คะแนนที่อนุมัติจะเป็นผลการประเมินของรอบนี้ หลังอนุมัติแล้วจะแก้ไขผลการตรวจไม่ได้",
    label: "อนุมัติแบบประเมิน",
    commentLabel: "ความเห็น (ไม่บังคับ)",
    required: false,
  },
  reject: {
    title: "ไม่อนุมัติแบบประเมิน",
    description: "แบบประเมินนี้จะถูกบันทึกว่าไม่ผ่านการพิจารณา กรุณาระบุเหตุผล",
    label: "ไม่อนุมัติแบบประเมิน",
    commentLabel: "เหตุผล",
    required: true,
  },
};

export function ReviewDetailPage({ submissionId }: { submissionId: Id }) {
  const bundleQuery = useBundle(submissionId);
  const bundle = bundleQuery.data;
  const { run, queryClient } = useAction();
  const [openEntryId, setOpenEntryId] = useState<Id | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Exclude<ReviewAction, "start"> | null>(null);
  const [actionComment, setActionComment] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);

  const model = useMemo(() => {
    if (!bundle) return null;
    const byNode = groupByNode(bundle.entries);
    const rows = visibleRows(bundle.nodes, bundle.entries);
    const names = new Map<string, string>();
    for (const row of rows)
      (byNode.get(row.node.id) ?? []).forEach((e, i) =>
        names.set(e.id, entryTitle(row.node, e, i)),
      );
    const proposed = computeTotals(bundle.nodes, bundle.entries, "proposed");
    const approved = computeTotals(bundle.nodes, bundle.entries, "approved");
    // Keep a heading only when something beneath it (or itself) has entries.
    const withEntries = new Set<Id>();
    const parentOf = new Map(bundle.nodes.map((n) => [n.id, n.parentId]));
    for (const e of bundle.entries) {
      let id: Id | null = e.nodeId;
      while (id) {
        withEntries.add(id);
        id = parentOf.get(id) ?? null;
      }
    }
    return {
      byNode,
      rows: rows.filter((r) => withEntries.has(r.node.id)),
      names,
      proposed,
      approved,
    };
  }, [bundle]);

  if (bundleQuery.error)
    return (
      <ErrorState
        message={errorMessage(bundleQuery.error)}
        onRetry={() => void bundleQuery.refetch()}
      />
    );
  if (!bundle || !model) return <LoadingBlock rows={10} />;

  const { submission, user } = bundle;
  const reviewable = canReviewEntries(submission.status);
  const actions = allowedReviewActions(submission.status);
  const pending = bundle.entries.filter((e) => e.review.decision === "pending").length;
  const refresh = () => {
    void bundleQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: keys.summaries(submission.periodId) });
    void queryClient.invalidateQueries({ queryKey: keys.audit });
  };
  const perform = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true);
    const ok =
      (await run(async () => {
        await work();
        return true;
      }, success)) === true;
    setBusy(false);
    if (ok) refresh();
    return ok;
  };
  const decide = (entryId: Id, input: EntryReviewInput) =>
    void perform(() => getService().reviewEntry(entryId, input), "บันทึกผลการตรวจแล้ว");

  return (
    <>
      <Link
        to="/reviews"
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> กลับไปรายการแบบประเมิน
      </Link>
      <PageHeader
        title={
          <button
            type="button"
            className="text-left text-primary underline-offset-4 hover:underline"
            aria-haspopup="dialog"
            onClick={() => setProfileOpen(true)}
          >
            {user.name}
          </button>
        }
        description={`${user.position} · ${user.department} · ${bundle.period.name} · ${bundle.version.name}`}
        actions={
          <>
            <SubmissionStatusBadge status={submission.status} />
            {actions.includes("start") && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void perform(
                    () => getService().applyReviewAction(submission.id, "start", ""),
                    "เริ่มตรวจแบบประเมินแล้ว",
                  )
                }
              >
                <Play /> เริ่มตรวจ
              </Button>
            )}
            {actions.includes("request_revision") && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setActionComment("");
                  setActionError(null);
                  setAction("request_revision");
                }}
              >
                <RotateCcw /> ส่งกลับให้แก้ไข
              </Button>
            )}
            {actions.includes("reject") && (
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
                disabled={busy}
                onClick={() => {
                  setActionComment("");
                  setActionError(null);
                  setAction("reject");
                }}
              >
                <X /> ไม่อนุมัติ
              </Button>
            )}
            {actions.includes("approve") && (
              <Button
                disabled={busy}
                onClick={() => {
                  setActionComment("");
                  setActionError(null);
                  setAction("approve");
                }}
              >
                <Check /> อนุมัติแบบประเมิน
              </Button>
            )}
          </>
        }
      />
      <EmployeeProfileDialog
        submissionId={submission.id}
        open={profileOpen}
        onOpenChange={setProfileOpen}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="คะแนนตั้งต้น"
          value={formatScore(grandTotal(bundle.nodes, model.proposed))}
          hint="ค่าที่ส่งมา ไม่เปลี่ยนตามการตรวจ"
        />
        <StatCard
          label="คะแนนที่ผู้ตรวจอนุมัติ"
          value={formatScore(grandTotal(bundle.nodes, model.approved))}
          hint="นับเฉพาะรายการที่อนุมัติแล้ว"
          tone="brand"
        />
        <StatCard
          label="รายการที่ยังไม่ตรวจ"
          value={`${pending}/${bundle.entries.length}`}
          hint={pending === 0 ? "ตรวจครบทุกรายการแล้ว" : "ต้องตรวจให้ครบก่อนอนุมัติ"}
        />
        <StatCard
          label="ส่งเมื่อ"
          value={<span className="text-base">{formatDateTime(submission.submittedAt)}</span>}
        />
      </div>

      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="surface min-w-0 overflow-hidden" aria-label="ภาระงานที่ส่งมา">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="w-10">
                  <span className="sr-only">ขยาย</span>
                </TableHead>
                <TableHead>เกณฑ์ / รายการ</TableHead>
                <TableHead className="w-24 text-right">หลักฐาน</TableHead>
                <TableHead className="w-28 text-right">คะแนนตั้งต้น</TableHead>
                <TableHead className="w-28 text-right">คะแนนที่อนุมัติ</TableHead>
                <TableHead className="w-36">ผลการตรวจ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {model.rows.map(({ node, number, depth }) => (
                <Fragment key={node.id}>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell />
                    <TableCell
                      className={cn(depth === 0 ? "font-semibold" : "font-medium")}
                      style={{ paddingLeft: `${0.5 + depth * 1}rem` }}
                    >
                      <span className="tabular mr-2 text-muted-foreground">{number || "—"}</span>
                      {node.title}
                      {node.scoring.cap !== null && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          (ไม่เกิน {node.scoring.cap})
                        </span>
                      )}
                    </TableCell>
                    <TableCell />
                    <TableCell className="text-right font-medium">
                      {formatScore(model.proposed.get(node.id) ?? 0)}
                    </TableCell>
                    <TableCell className="text-right font-medium text-primary">
                      {formatScore(model.approved.get(node.id) ?? 0)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                  {(model.byNode.get(node.id) ?? []).map((entry) => {
                    const open = openEntryId === entry.id;
                    const title = model.names.get(entry.id) ?? "รายการ";
                    const { review } = entry;
                    return (
                      <Fragment key={entry.id}>
                        <TableRow
                          className={cn(
                            "cursor-pointer",
                            open && "bg-primary-soft/60 hover:bg-primary-soft/60",
                          )}
                          onClick={() => setOpenEntryId(open ? null : entry.id)}
                        >
                          <TableCell className="py-1.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-expanded={open}
                              aria-label={`${open ? "ซ่อน" : "แสดง"}รายละเอียด ${title}`}
                            >
                              {open ? <ChevronDown /> : <ChevronRight />}
                            </Button>
                          </TableCell>
                          <TableCell
                            className="max-w-0"
                            style={{ paddingLeft: `${1.5 + depth * 1}rem` }}
                          >
                            <span className="block truncate">{title}</span>
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground">
                            {entry.attachments.length} ไฟล์
                          </TableCell>
                          <TableCell className="text-right">
                            {formatScore(entry.proposedScore)}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {review.decision === "approved"
                              ? formatScore(review.approvedScore ?? entry.proposedScore)
                              : review.decision === "rejected"
                                ? "0"
                                : "—"}
                          </TableCell>
                          <TableCell>
                            <DecisionBadge decision={review.decision} />
                          </TableCell>
                        </TableRow>
                        {open && (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={6} className="bg-card p-0">
                              <div className="space-y-5 border-l-2 border-primary px-5 py-5">
                                <CriterionGuide node={node} forReviewer />
                                <EntryDetails node={node} entry={entry} onPreview={setPreview} />
                                <EvidenceReviewPanel
                                  submissionId={submission.id}
                                  entryId={entry.id}
                                  attachments={entry.attachments}
                                  history={bundle.evidenceAssessments}
                                  onPreview={setPreview}
                                  onSaved={refresh}
                                />
                                <EntryReviewPanel
                                  entry={entry}
                                  canReview={reviewable}
                                  busy={busy}
                                  onDecide={(input) => decide(entry.id, input)}
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </Fragment>
              ))}
              <TableRow className="border-t-2 bg-muted/50 hover:bg-muted/50">
                <TableCell />
                <TableCell className="font-semibold">รวมทั้งหมด</TableCell>
                <TableCell />
                <TableCell className="text-right font-semibold">
                  {formatScore(grandTotal(bundle.nodes, model.proposed))}
                </TableCell>
                <TableCell className="text-right font-semibold text-primary">
                  {formatScore(grandTotal(bundle.nodes, model.approved))}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </section>

        <div className="space-y-4">
          <SectionCard title="ความเห็นเพิ่มเติม">
            <form
              className="space-y-3 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!note.trim()) return;
                void perform(
                  () => getService().addReviewComment(submission.id, note),
                  "บันทึกความเห็นแล้ว",
                ).then((ok) => ok && setNote(""));
              }}
            >
              <FormField label="ความเห็นต่อแบบประเมินนี้" help="จะถูกบันทึกในประวัติและบุคลากรมองเห็นได้">
                {(c) => (
                  <Textarea
                    {...c}
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                )}
              </FormField>
              <Button type="submit" size="sm" variant="outline" disabled={busy || !note.trim()}>
                <Send /> บันทึกความเห็น
              </Button>
            </form>
          </SectionCard>
          <SectionCard title="ประวัติการตรวจ" description="บันทึกทุกการเปลี่ยนแปลง ไม่สามารถแก้ไขย้อนหลัง">
            <HistoryTimeline events={bundle.history} entryNames={model.names} />
          </SectionCard>
        </div>
      </div>

      <Dialog open={action !== null} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent className="sm:max-w-lg">
          {action && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (ACTION_TEXT[action].required && !actionComment.trim())
                  return setActionError("กรุณาระบุเหตุผล");
                void perform(
                  () => getService().applyReviewAction(submission.id, action, actionComment),
                  "บันทึกผลการพิจารณาแล้ว",
                ).then((ok) => ok && setAction(null));
              }}
            >
              <DialogHeader>
                <DialogTitle>{ACTION_TEXT[action].title}</DialogTitle>
                <DialogDescription>{ACTION_TEXT[action].description}</DialogDescription>
              </DialogHeader>
              <FormField
                label={ACTION_TEXT[action].commentLabel}
                required={ACTION_TEXT[action].required}
                error={actionError}
              >
                {(c) => (
                  <Textarea
                    {...c}
                    rows={3}
                    value={actionComment}
                    onChange={(e) => setActionComment(e.target.value)}
                  />
                )}
              </FormField>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAction(null)}>
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  disabled={busy}
                  variant={action === "reject" ? "destructive" : "default"}
                >
                  {ACTION_TEXT[action].label}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AttachmentPreviewDialog attachment={preview} onClose={() => setPreview(null)} />
    </>
  );
}
