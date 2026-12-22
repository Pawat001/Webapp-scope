import { useEffect, useState } from "react";
import { ToneBadge } from "@/components/common/status-badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeScoring } from "@/domain/scoring";
import type { Id } from "@/domain/types";
import { cn } from "@/lib/utils";
import { NodeActions, type NodeActionHandlers } from "./node-actions";
import type { CriteriaRow } from "./rows";

interface Props {
  rows: CriteriaRow[];
  usage: Record<Id, number>;
  selectedId: Id | null;
  readOnly: boolean;
  onSelect: (id: Id) => void;
  onRename: (id: Id, title: string) => void;
  handlers: NodeActionHandlers;
}

/** Title cell that edits in place and saves when the user leaves the box. */
function TitleCell({ value, depth, disabled, onCommit }: { value: string; depth: number; disabled: boolean; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      value={draft}
      disabled={disabled}
      aria-label="ชื่อเกณฑ์"
      onChange={(event) => setDraft(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onBlur={() => draft.trim() !== value && draft.trim() !== "" ? onCommit(draft.trim()) : setDraft(value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(value);
      }}
      className={cn(
        "h-8 border-transparent bg-transparent px-2 shadow-none hover:border-input focus-visible:border-input focus-visible:bg-card disabled:opacity-100",
        depth === 0 && "font-semibold",
      )}
    />
  );
}

export function CriteriaTable({ rows, usage, selectedId, readOnly, onSelect, onRename, handlers }: Props) {
  return (
    <Table className="min-w-[860px]">
      <TableHeader>
        <TableRow className="bg-muted/50 hover:bg-muted/50">
          <TableHead className="w-20">ลำดับ</TableHead>
          <TableHead>เกณฑ์การประเมิน</TableHead>
          <TableHead className="w-28">ช่องข้อมูล</TableHead>
          <TableHead className="w-64">การให้คะแนน</TableHead>
          <TableHead className="w-24">หลักฐาน</TableHead>
          <TableHead className="w-28">ใช้แล้ว</TableHead>
          <TableHead className="w-28">สถานะ</TableHead>
          <TableHead className="w-12">
            <span className="sr-only">การทำงาน</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ node, depth, number }) => {
          const archived = node.status === "archived";
          return (
            <TableRow
              key={node.id}
              data-state={node.id === selectedId ? "selected" : undefined}
              onClick={() => onSelect(node.id)}
              className="cursor-pointer data-[state=selected]:bg-primary-soft"
            >
              <TableCell className="font-medium text-muted-foreground">{number || "—"}</TableCell>
              <TableCell className="py-1.5">
                <div style={{ paddingLeft: `${depth * 1.25}rem` }}>
                  <TitleCell
                    value={node.title}
                    depth={depth}
                    disabled={readOnly || archived}
                    onCommit={(title) => onRename(node.id, title)}
                  />
                </div>
              </TableCell>
              <TableCell>{node.acceptsEntries ? `${node.fields.length} ช่อง` : "—"}</TableCell>
              <TableCell className="text-muted-foreground">{describeScoring(node.scoring)}</TableCell>
              <TableCell>{node.acceptsEntries ? `${node.evidence.length} รายการ` : "—"}</TableCell>
              <TableCell>{usage[node.id] ? `${usage[node.id]} รายการ` : "—"}</TableCell>
              <TableCell>
                <ToneBadge tone={archived ? "neutral" : "success"}>{archived ? "เก็บเข้าคลัง" : "ใช้งาน"}</ToneBadge>
              </TableCell>
              <TableCell className="py-1">
                <NodeActions node={node} handlers={handlers} disabled={readOnly} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
