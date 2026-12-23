import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Fragment } from "react";
import { ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Attachment, Id, WorkloadEntry } from "@/domain/types";
import type { PersonnelEvidenceAssessment, PersonnelWorkloadCriterion } from "@/services";
import { validateWorkloadEntry } from "@/domain/validation";
import { cn } from "@/lib/utils";
import { CriterionGuide } from "./criterion-guide";
import { EntryDetails } from "./entry-details";
import { EntryForm } from "./entry-form";
import { entryTitle } from "./entry-helpers";
import type { EntryEditor } from "./use-entry-editor";

interface Props {
  node: PersonnelWorkloadCriterion;
  number: string;
  depth: number;
  entries: WorkloadEntry[];
  editableEntryIds: ReadonlySet<Id>;
  allowAdd: boolean;
  evidenceAssessments: PersonnelEvidenceAssessment[];
  showErrors: boolean;
  openEntryId: Id | null;
  editor: EntryEditor;
  onOpenEntry: (id: Id | null) => void;
  onDeleteEntry: (entry: WorkloadEntry, title: string) => void;
  onPreview: (attachment: Attachment) => void;
}

/** One criterion in the staff form: its guidance and a table of the entries recorded under it. */
export function CriterionSection({ node, number, depth, entries, editableEntryIds, allowAdd, evidenceAssessments, showErrors, openEntryId, editor, onOpenEntry, onDeleteEntry, onPreview }: Props) {
  const Heading = depth <= 1 ? "h3" : "h4";
  const canAdd = allowAdd && node.status === "active" && (node.allowMultipleEntries || entries.length === 0);
  const hasEditableEntries = entries.some((entry) => editableEntryIds.has(entry.id));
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
            {node.description}
          </p>
        </div>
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
                <TableHead className="w-36">ข้อมูล</TableHead>
                {hasEditableEntries && <TableHead className="w-12"><span className="sr-only">ลบ</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry, index) => {
                const open = openEntryId === entry.id;
                const entryEditable = editableEntryIds.has(entry.id);
                const title = entryTitle(node, entry, index);
                const missing = validateWorkloadEntry(node, entry).count;
                return (
                  <Fragment key={entry.id}>
                    <TableRow className={cn("cursor-pointer", open && "bg-primary-soft/60 hover:bg-primary-soft/60")} onClick={() => onOpenEntry(open ? null : entry.id)}>
                      <TableCell className="py-1.5">
                        <Button variant="ghost" size="icon" className="size-7" aria-expanded={open} aria-label={`${open ? "ซ่อน" : "แสดง"}รายละเอียด ${title}`}>
                          {open ? <ChevronDown /> : <ChevronRight />}
                        </Button>
                      </TableCell>
                      <TableCell className="max-w-0 font-medium"><span className="block truncate">{title}</span></TableCell>
                      <TableCell>
                        {missing === 0 ? <ToneBadge tone="success">ครบถ้วน</ToneBadge> : <ToneBadge tone="warning">ขาด {missing} รายการ</ToneBadge>}
                      </TableCell>
                      {hasEditableEntries && (
                        <TableCell className="py-1.5">
                          {entryEditable && (
                            <Button variant="ghost" size="icon" className="size-8 text-destructive hover:text-destructive" aria-label={`ลบ ${title}`} onClick={(e) => { e.stopPropagation(); onDeleteEntry(entry, title); }}>
                              <Trash2 />
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                    {open && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={hasEditableEntries ? 4 : 3} className="bg-card p-0">
                          <div className="space-y-4 border-l-2 border-primary px-5 py-5">
                            {entryEditable ? (
                              <EntryForm node={node} entry={entry} evidenceAssessments={evidenceAssessments} showErrors={showErrors} editor={editor} onPreview={onPreview} />
                            ) : (
                              <EntryDetails node={node} entry={entry} evidenceAssessments={evidenceAssessments} onPreview={onPreview} />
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

      {entries.length === 0 && !canAdd && <p className="mt-3 text-sm text-muted-foreground">ไม่มีรายการ</p>}
      {canAdd && (
        <Button variant={entries.length === 0 ? "outline" : "ghost"} size="sm" className="mt-3" onClick={() => void add()} aria-label={`เพิ่มรายการใน ${node.title}`}>
          <Plus /> {entries.length === 0 ? "เพิ่มรายการ" : "เพิ่มอีกรายการ"}
        </Button>
      )}
    </section>
  );
}
