import { ChevronDown, ChevronRight, MessageSquareWarning, Plus, Trash2 } from "lucide-react";
import { Fragment } from "react";
import { DecisionBadge, ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeScoring, formatScore } from "@/domain/scoring";
import type { AssessmentNode, Attachment, Id, WorkEntry } from "@/domain/types";
import { validateEntry } from "@/domain/validation";
import { cn } from "@/lib/utils";
import { CriterionGuide } from "./criterion-guide";
import { EntryDetails } from "./entry-details";
import { EntryForm } from "./entry-form";
import { entryTitle } from "./entry-helpers";
import type { EntryEditor } from "./use-entry-editor";

interface Props {
  node: AssessmentNode;
  number: string;
  depth: number;
  entries: WorkEntry[];
  total: number;
  editable: boolean;
  showErrors: boolean;
  openEntryId: Id | null;
  editor: EntryEditor;
  onOpenEntry: (id: Id | null) => void;
  onDeleteEntry: (entry: WorkEntry, title: string) => void;
  onPreview: (attachment: Attachment) => void;
}

/** One criterion in the staff form: its guidance and a table of the entries recorded under it. */
export function CriterionSection({ node, number, depth, entries, total, editable, showErrors, openEntryId, editor, onOpenEntry, onDeleteEntry, onPreview }: Props) {
  const Heading = depth <= 1 ? "h3" : "h4";
  const canAdd = editable && node.status === "active" && (node.allowMultipleEntries || entries.length === 0);
  const add = async () => {
    const entry = await editor.addEntry(node.id);
    if (entry) onOpenEntry(entry.id);
  };

  if (!node.acceptsEntries) {
    return (
      <div className="border-b bg-muted/40 px-5 py-2.5" id={`criterion-${node.id}`}>
        <Heading className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
          <span className="tabular text-muted-foreground">{number}</span>
          {node.title}
          {node.scoring.cap !== null && <span className="text-xs font-normal text-muted-foreground">(รวมไม่เกิน {node.scoring.cap} คะแนน)</span>}
        </Heading>
        {node.description && <p className="text-xs text-muted-foreground">{node.description}</p>}
      </div>
    );
  }

  return (
    <section className="border-b px-5 py-4 last:border-b-0" id={`criterion-${node.id}`} aria-labelledby={`criterion-title-${node.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading id={`criterion-title-${node.id}`} className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
            <span className="tabular text-muted-foreground">{number}</span>
            {node.title}
            {node.status === "archived" && <ToneBadge tone="neutral">เกณฑ์นี้ถูกเก็บเข้าคลังแล้ว</ToneBadge>}
          </Heading>
          <p className="text-xs text-muted-foreground">
            {node.description ? `${node.description} · ` : ""}
            {describeScoring(node.scoring)}
          </p>
        </div>
        {entries.length > 0 && (
          <p className="shrink-0 text-sm text-muted-foreground">
            รวม <span className="tabular font-semibold text-foreground">{formatScore(total)}</span> คะแนน
          </p>
        )}
      </div>
      <div className="mt-2">
        <CriterionGuide node={node} />
      </div>

      {entries.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-md border">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="w-10"><span className="sr-only">ขยาย</span></TableHead>
                <TableHead>รายการ</TableHead>
                <TableHead className="w-28 text-right">คะแนนที่เสนอ</TableHead>
                <TableHead className="w-40">ผลการตรวจ</TableHead>
                <TableHead className="w-36">ข้อมูล</TableHead>
                {editable && <TableHead className="w-12"><span className="sr-only">ลบ</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry, index) => {
                const open = openEntryId === entry.id;
                const title = entryTitle(node, entry, index);
                const missing = validateEntry(node, entry).count;
                const { review } = entry;
                return (
                  <Fragment key={entry.id}>
                    <TableRow className={cn("cursor-pointer", open && "bg-primary-soft/60 hover:bg-primary-soft/60")} onClick={() => onOpenEntry(open ? null : entry.id)}>
                      <TableCell className="py-1.5">
                        <Button variant="ghost" size="icon" className="size-7" aria-expanded={open} aria-label={`${open ? "ซ่อน" : "แสดง"}รายละเอียด ${title}`}>
                          {open ? <ChevronDown /> : <ChevronRight />}
                        </Button>
                      </TableCell>
                      <TableCell className="max-w-0 font-medium"><span className="block truncate">{title}</span></TableCell>
                      <TableCell className="text-right font-medium">{formatScore(entry.proposedScore)}</TableCell>
                      <TableCell>
                        {review.decision === "pending" ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span className="flex flex-wrap items-center gap-1.5">
                            <DecisionBadge decision={review.decision} />
                            {review.decision === "approved" && review.approvedScore !== null && review.approvedScore !== entry.proposedScore && (
                              <span className="tabular text-xs text-muted-foreground">ปรับเป็น {formatScore(review.approvedScore)}</span>
                            )}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {missing === 0 ? <ToneBadge tone="success">ครบถ้วน</ToneBadge> : <ToneBadge tone="warning">ขาด {missing} รายการ</ToneBadge>}
                      </TableCell>
                      {editable && (
                        <TableCell className="py-1.5">
                          <Button variant="ghost" size="icon" className="size-8 text-destructive hover:text-destructive" aria-label={`ลบ ${title}`} onClick={(e) => { e.stopPropagation(); onDeleteEntry(entry, title); }}>
                            <Trash2 />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                    {open && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={editable ? 6 : 5} className="bg-card p-0">
                          <div className="space-y-4 border-l-2 border-primary px-5 py-5">
                            {review.comment && review.decision !== "pending" && (
                              <div role="note" className={cn("flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm", review.decision === "approved" ? "border-success/25 bg-success-soft text-success" : "border-warning/30 bg-warning-soft text-warning")}>
                                <MessageSquareWarning className="mt-0.5 size-4 shrink-0" aria-hidden />
                                <p><span className="font-medium">ความเห็นจากผู้ตรวจ:</span> {review.comment}</p>
                              </div>
                            )}
                            {editable ? (
                              <EntryForm node={node} entry={entry} showErrors={showErrors} editor={editor} onPreview={onPreview} />
                            ) : (
                              <EntryDetails node={node} entry={entry} onPreview={onPreview} />
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {entries.length === 0 && !editable && <p className="mt-3 text-sm text-muted-foreground">ไม่มีรายการ</p>}
      {canAdd && (
        <Button variant={entries.length === 0 ? "outline" : "ghost"} size="sm" className="mt-3" onClick={() => void add()} aria-label={`เพิ่มรายการใน ${node.title}`}>
          <Plus /> {entries.length === 0 ? "เพิ่มรายการ" : "เพิ่มอีกรายการ"}
        </Button>
      )}
    </section>
  );
}
