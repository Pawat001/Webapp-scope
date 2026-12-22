import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { descendantIds, flattenTree } from "@/domain/tree";
import type { AssessmentNode, Id } from "@/domain/types";

const ROOT = "__root__";

export function MoveDialog({ node, nodes, onClose, onMove }: { node: AssessmentNode | null; nodes: AssessmentNode[]; onClose: () => void; onMove: (parentId: Id | null) => void }) {
  const [target, setTarget] = useState<string>(ROOT);
  useEffect(() => {
    if (node) setTarget(node.parentId ?? ROOT);
  }, [node]);
  const blocked = node ? new Set([node.id, ...descendantIds(nodes, node.id)]) : new Set<Id>();
  const choices = flattenTree(nodes).filter((row) => !blocked.has(row.node.id));

  return (
    <Dialog open={node !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>ย้ายเกณฑ์</DialogTitle>
          <DialogDescription>เลือกหัวข้อที่จะย้าย “{node?.title}” พร้อมเกณฑ์ย่อยทั้งหมดไปไว้ภายใต้ ลำดับข้อจะคำนวณใหม่ให้อัตโนมัติ</DialogDescription>
        </DialogHeader>
        <RadioGroup value={target} onValueChange={setTarget} className="max-h-80 gap-0 overflow-y-auto rounded-md border" aria-label="หัวข้อปลายทาง">
          <div className="flex items-center gap-3 border-b px-3 py-2.5">
            <RadioGroupItem value={ROOT} id="move-root" />
            <Label htmlFor="move-root" className="flex-1 font-medium">ระดับบนสุด (เป็นหมวดหลัก)</Label>
          </div>
          {choices.map(({ node: choice, depth, number }) => (
            <div key={choice.id} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0" style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}>
              <RadioGroupItem value={choice.id} id={`move-${choice.id}`} />
              <Label htmlFor={`move-${choice.id}`} className="flex-1 font-normal">
                <span className="tabular mr-2 text-muted-foreground">{number}</span>
                {choice.title}
              </Label>
            </div>
          ))}
        </RadioGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button disabled={!node || target === (node.parentId ?? ROOT)} onClick={() => onMove(target === ROOT ? null : target)}>ย้ายมาที่นี่</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
