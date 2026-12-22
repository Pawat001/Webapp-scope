import { Lock, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { FormField } from "@/components/common/form-field";
import { ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentField, AssessmentNode, NodeNotes } from "@/domain/types";
import type { NodePatch } from "@/services";
import { EvidenceEditor } from "./evidence-editor";
import { FieldBuilder, TextAreaField } from "./field-builder";
import { ScoringEditor } from "./scoring-editor";

interface Props {
  node: AssessmentNode;
  number: string;
  usageCount: number;
  readOnly: boolean;
  /** Bumped when a criterion was just created, to put the cursor in its name box. */
  focusToken: number;
  onPatch: (patch: NodePatch) => void;
  onClose: () => void;
}

const NOTE_FIELDS: { key: keyof NodeNotes; label: string; help?: string }[] = [
  { key: "instructions", label: "คำแนะนำในการกรอก", help: "แสดงที่ส่วนบนของเกณฑ์ในแบบฟอร์มของบุคลากร" },
  { key: "conditions", label: "เงื่อนไขการประเมิน" },
  { key: "validity", label: "ช่วงเวลาที่นับผลงาน" },
  { key: "explanation", label: "คำอธิบายเพิ่มเติม" },
  { key: "notes", label: "หมายเหตุ" },
  { key: "remarks", label: "ข้อสังเกตสำหรับผู้ตรวจ", help: "แสดงเฉพาะผู้ดูแลระบบที่ทำหน้าที่ตรวจประเมิน" },
];

export function NodeEditor({
  node,
  number,
  usageCount,
  readOnly,
  focusToken,
  onPatch,
  onClose,
}: Props) {
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusToken > 0) {
      titleRef.current?.focus();
      titleRef.current?.select();
    }
  }, [focusToken, node.id]);

  const locked = readOnly || node.status === "archived";

  const changeFields = (fields: AssessmentField[]) => {
    // Drop scoring links to fields that no longer exist.
    const ids = new Set(fields.map((f) => f.id));
    const { sourceFieldId, multiplierFieldId } = node.scoring;
    const stale =
      (sourceFieldId && !ids.has(sourceFieldId)) ||
      (multiplierFieldId && !ids.has(multiplierFieldId));
    onPatch(
      stale
        ? {
            fields,
            scoring: {
              ...node.scoring,
              sourceFieldId: sourceFieldId && ids.has(sourceFieldId) ? sourceFieldId : null,
              multiplierFieldId:
                multiplierFieldId && ids.has(multiplierFieldId) ? multiplierFieldId : null,
            },
          }
        : { fields },
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start gap-3 border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">
            {number ? `เกณฑ์ข้อ ${number}` : "เกณฑ์ที่เก็บเข้าคลัง"}
          </p>
          <h2 className="truncate text-base font-semibold">{node.title || "(ยังไม่ได้ตั้งชื่อ)"}</h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {node.status === "archived" && <ToneBadge tone="neutral">เก็บเข้าคลัง</ToneBadge>}
            {usageCount > 0 && <ToneBadge tone="info">มีภาระงานอ้างอิง {usageCount} รายการ</ToneBadge>}
            {locked && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3.5" aria-hidden /> อ่านอย่างเดียว
              </span>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label="ปิดแผงแก้ไข"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>

      <Tabs defaultValue="general" className="flex min-h-0 flex-1 flex-col">
        <div className="overflow-x-auto border-b px-5 pt-3">
          <TabsList className="h-auto gap-1 bg-transparent p-0">
            {[
              ["general", "ทั่วไป"],
              ["fields", `ช่องข้อมูล (${node.fields.length})`],
              ["scoring", "คะแนน"],
              ["evidence", `หลักฐาน (${node.evidence.length})`],
              ["notes", "หมายเหตุ"],
            ].map(([value, label]) => (
              <TabsTrigger
                key={value}
                value={value ?? ""}
                className="rounded-none border-b-2 border-transparent px-3 pb-2.5 pt-1.5 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <TabsContent value="general" className="mt-0 space-y-5">
            <FormField
              label="ชื่อเกณฑ์"
              required
              error={node.title.trim() === "" ? "กรุณาตั้งชื่อเกณฑ์" : null}
            >
              {(control) => (
                <Input
                  {...control}
                  ref={titleRef}
                  value={node.title}
                  disabled={locked}
                  onChange={(e) => onPatch({ title: e.target.value })}
                />
              )}
            </FormField>
            <FormField label="คำอธิบาย">
              {(control) => (
                <Textarea
                  {...control}
                  rows={3}
                  value={node.description}
                  disabled={locked}
                  onChange={(e) => onPatch({ description: e.target.value })}
                />
              )}
            </FormField>
            <div className="space-y-4 rounded-md border p-4">
              <div className="flex items-start gap-3">
                <Switch
                  id="accepts"
                  className="mt-0.5"
                  checked={node.acceptsEntries}
                  disabled={locked}
                  onCheckedChange={(acceptsEntries) => onPatch({ acceptsEntries })}
                />
                <div>
                  <Label htmlFor="accepts">ให้บุคลากรบันทึกภาระงานในเกณฑ์นี้</Label>
                  <p className="text-xs text-muted-foreground">
                    ปิดไว้หากเกณฑ์นี้เป็นเพียงหัวข้อสำหรับจัดกลุ่มเกณฑ์ย่อย
                  </p>
                </div>
              </div>
              {node.acceptsEntries && (
                <div className="flex items-start gap-3">
                  <Switch
                    id="multiple"
                    className="mt-0.5"
                    checked={node.allowMultipleEntries}
                    disabled={locked}
                    onCheckedChange={(allowMultipleEntries) => onPatch({ allowMultipleEntries })}
                  />
                  <div>
                    <Label htmlFor="multiple">บันทึกได้หลายรายการ</Label>
                    <p className="text-xs text-muted-foreground">เช่น หลายรายวิชา หรือหลายบทความ</p>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>
          <TabsContent value="fields" className="mt-0">
            {node.acceptsEntries ? (
              <FieldBuilder fields={node.fields} readOnly={locked} onChange={changeFields} />
            ) : (
              <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                หัวข้อจัดกลุ่มไม่มีช่องข้อมูล หากต้องการให้บุคลากรกรอกข้อมูลในเกณฑ์นี้ ให้เปิด
                “ให้บุคลากรบันทึกภาระงานในเกณฑ์นี้” ในแท็บทั่วไป
              </p>
            )}
          </TabsContent>
          <TabsContent value="scoring" className="mt-0">
            <ScoringEditor
              scoring={node.scoring}
              fields={node.fields}
              acceptsEntries={node.acceptsEntries}
              readOnly={locked}
              onChange={(scoring) => onPatch({ scoring })}
            />
          </TabsContent>
          <TabsContent value="evidence" className="mt-0">
            {node.acceptsEntries ? (
              <EvidenceEditor
                evidence={node.evidence}
                instructions={node.evidenceInstructions}
                readOnly={locked}
                onChange={onPatch}
              />
            ) : (
              <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                หัวข้อจัดกลุ่มไม่ต้องแนบเอกสารหลักฐาน
              </p>
            )}
          </TabsContent>
          <TabsContent value="notes" className="mt-0 space-y-4">
            {NOTE_FIELDS.map(({ key, label, help }) => (
              <TextAreaField
                key={key}
                label={label}
                {...(help ? { help } : {})}
                value={node.notes[key]}
                readOnly={locked}
                onChange={(value) => onPatch({ notes: { ...node.notes, [key]: value } })}
              />
            ))}
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
