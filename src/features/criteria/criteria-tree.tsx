import { ChevronDown, ChevronRight, GripVertical, Plus } from "lucide-react";
import { useState, type DragEvent } from "react";
import { ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { describeScoring } from "@/domain/scoring";
import type { AssessmentNode, Id } from "@/domain/types";
import { cn } from "@/lib/utils";
import { NodeActions, type NodeActionHandlers } from "./node-actions";
import type { CriteriaRow } from "./rows";

export type DropZone = "before" | "inside" | "after";

interface Props {
  rows: CriteriaRow[];
  usage: Record<Id, number>;
  selectedId: Id | null;
  collapsed: Set<Id>;
  readOnly: boolean;
  /** Drag-and-drop is switched off while a search or filter hides part of the hierarchy. */
  canDrag: boolean;
  onSelect: (id: Id) => void;
  onToggle: (id: Id) => void;
  onDrop: (draggedId: Id, target: AssessmentNode, zone: DropZone) => void;
  handlers: NodeActionHandlers;
}

export function CriteriaTree({ rows, usage, selectedId, collapsed, readOnly, canDrag, onSelect, onToggle, onDrop, handlers }: Props) {
  const [dragId, setDragId] = useState<Id | null>(null);
  const [hint, setHint] = useState<{ id: Id; zone: DropZone } | null>(null);

  const zoneOf = (event: DragEvent<HTMLLIElement>): DropZone => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - box.top) / box.height;
    return ratio < 0.28 ? "before" : ratio > 0.72 ? "after" : "inside";
  };

  return (
    <ul role="tree" aria-label="โครงสร้างเกณฑ์การประเมิน" className="divide-y">
      {rows.map(({ node, depth, number, hasChildren, context }) => {
        const archived = node.status === "archived";
        const selected = node.id === selectedId;
        const open = !collapsed.has(node.id);
        const active = hint?.id === node.id ? hint.zone : null;
        return (
          <li
            key={node.id}
            role="treeitem"
            aria-level={depth + 1}
            aria-selected={selected}
            aria-expanded={hasChildren ? open : undefined}
            draggable={canDrag && !archived}
            onDragStart={(event) => {
              setDragId(node.id);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", node.id);
            }}
            onDragEnd={() => {
              setDragId(null);
              setHint(null);
            }}
            onDragOver={(event) => {
              if (!dragId || dragId === node.id || archived) return;
              event.preventDefault();
              const zone = zoneOf(event);
              if (hint?.id !== node.id || hint.zone !== zone) setHint({ id: node.id, zone });
            }}
            onDragLeave={() => hint?.id === node.id && setHint(null)}
            onDrop={(event) => {
              event.preventDefault();
              if (dragId && dragId !== node.id) onDrop(dragId, node, zoneOf(event));
              setDragId(null);
              setHint(null);
            }}
            className={cn(
              "group relative flex items-center gap-1 py-1.5 pr-2 transition-colors",
              selected ? "bg-primary-soft" : "hover:bg-muted/60",
              dragId === node.id && "opacity-40",
              active === "inside" && "bg-primary-soft ring-2 ring-inset ring-primary",
              active === "before" && "shadow-[inset_0_2px_0_0_var(--color-primary)]",
              active === "after" && "shadow-[inset_0_-2px_0_0_var(--color-primary)]",
            )}
            style={{ paddingLeft: `${0.5 + depth * 1.5}rem` }}
          >
            <GripVertical
              className={cn("size-4 shrink-0 text-muted-foreground/50", canDrag && !archived ? "cursor-grab" : "invisible")}
              aria-hidden
            />
            {hasChildren ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                aria-label={open ? `ย่อ ${node.title}` : `ขยาย ${node.title}`}
                onClick={() => onToggle(node.id)}
              >
                {open ? <ChevronDown /> : <ChevronRight />}
              </Button>
            ) : (
              <span className="size-7 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => onSelect(node.id)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-sm py-1 text-left"
            >
              <span className="tabular w-12 shrink-0 text-sm font-medium text-muted-foreground">{number || "—"}</span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-sm",
                    depth === 0 ? "font-semibold" : "font-medium",
                    (archived || context) && "text-muted-foreground",
                    archived && "line-through decoration-muted-foreground/50",
                  )}
                >
                  {node.title || "(ยังไม่ได้ตั้งชื่อ)"}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {node.acceptsEntries
                    ? `${node.fields.length} ช่องข้อมูล · ${describeScoring(node.scoring)} · หลักฐาน ${node.evidence.length} รายการ`
                    : describeScoring(node.scoring) === "ไม่มีคะแนน"
                      ? "หัวข้อจัดกลุ่ม"
                      : `หัวข้อจัดกลุ่ม · ${describeScoring(node.scoring)}`}
                  {(usage[node.id] ?? 0) > 0 && ` · มีภาระงาน ${usage[node.id]} รายการ`}
                </span>
              </span>
              {archived && <ToneBadge tone="neutral">เก็บเข้าคลัง</ToneBadge>}
            </button>
            {!readOnly && !archived && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`เพิ่มเกณฑ์ย่อยใน ${node.title}`}
                onClick={() => handlers.onAddChild(node)}
              >
                <Plus />
              </Button>
            )}
            <NodeActions node={node} handlers={handlers} disabled={readOnly} />
          </li>
        );
      })}
    </ul>
  );
}
