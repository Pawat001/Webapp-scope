import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Copy, CornerDownRight, FolderInput, MoreHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AssessmentNode } from "@/domain/types";

export interface NodeActionHandlers {
  onAddChild: (node: AssessmentNode) => void;
  onDuplicate: (node: AssessmentNode) => void;
  onMoveBy: (node: AssessmentNode, direction: -1 | 1) => void;
  onMoveTo: (node: AssessmentNode) => void;
  onArchive: (node: AssessmentNode) => void;
  onRestore: (node: AssessmentNode) => void;
  onDelete: (node: AssessmentNode) => void;
}

export function NodeActions({ node, handlers, disabled }: { node: AssessmentNode; handlers: NodeActionHandlers; disabled: boolean }) {
  const archived = node.status === "archived";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          disabled={disabled}
          aria-label={`การทำงานกับ ${node.title}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        {archived ? (
          <DropdownMenuItem onSelect={() => handlers.onRestore(node)}>
            <ArchiveRestore aria-hidden /> นำกลับมาใช้
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => handlers.onAddChild(node)}>
              <CornerDownRight aria-hidden /> เพิ่มเกณฑ์ย่อย
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handlers.onDuplicate(node)}>
              <Copy aria-hidden /> ทำสำเนา
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => handlers.onMoveBy(node, -1)}>
              <ArrowUp aria-hidden /> เลื่อนขึ้น
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handlers.onMoveBy(node, 1)}>
              <ArrowDown aria-hidden /> เลื่อนลง
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handlers.onMoveTo(node)}>
              <FolderInput aria-hidden /> ย้ายไปไว้ใต้หัวข้ออื่น…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => handlers.onArchive(node)}>
              <Archive aria-hidden /> เก็บเข้าคลัง
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => handlers.onDelete(node)}>
          <Trash2 aria-hidden /> ลบ
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
