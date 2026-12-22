import { Paperclip, Plus, Trash2 } from "lucide-react";
import { FormField, NumberInput } from "@/components/common/form-field";
import { EmptyState } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createEvidence } from "@/domain/factories";
import type { EvidenceRequirement, FileCategory } from "@/domain/types";
import { FILE_CATEGORIES } from "@/domain/validation";
import { TextAreaField } from "./field-builder";

interface Props {
  evidence: EvidenceRequirement[];
  instructions: string;
  readOnly: boolean;
  onChange: (patch: { evidence?: EvidenceRequirement[]; evidenceInstructions?: string }) => void;
}

const CATEGORIES = Object.keys(FILE_CATEGORIES) as FileCategory[];

export function EvidenceEditor({ evidence, instructions, readOnly, onChange }: Props) {
  const patch = (id: string, change: Partial<EvidenceRequirement>) =>
    onChange({ evidence: evidence.map((e) => (e.id === id ? { ...e, ...change } : e)) });

  return (
    <div className="space-y-4">
      {evidence.length === 0 && (
        <div className="rounded-md border border-dashed">
          <EmptyState icon={Paperclip} title="ยังไม่ได้กำหนดเอกสารหลักฐาน" description="เพิ่มรายการเอกสารที่บุคลากรต้องแนบประกอบภาระงานนี้" className="py-8" />
        </div>
      )}
      {evidence.map((item, index) => (
        <fieldset key={item.id} className="space-y-4 rounded-md border p-4">
          <legend className="sr-only">เอกสารหลักฐานที่ {index + 1}</legend>
          <div className="flex items-start gap-2">
            <FormField label={`ชื่อเอกสารที่ ${index + 1}`} required className="flex-1">
              {(control) => <Input {...control} value={item.label} disabled={readOnly} onChange={(e) => patch(item.id, { label: e.target.value })} />}
            </FormField>
            <Button variant="ghost" size="icon" className="mt-6 shrink-0 text-destructive hover:text-destructive" disabled={readOnly} aria-label={`ลบเอกสาร ${item.label}`} onClick={() => onChange({ evidence: evidence.filter((e) => e.id !== item.id) })}>
              <Trash2 />
            </Button>
          </div>
          <FormField label="คำอธิบายเอกสาร">
            {(control) => <Input {...control} value={item.description} disabled={readOnly} onChange={(e) => patch(item.id, { description: e.target.value })} />}
          </FormField>
          <div>
            <p className="mb-2 text-sm font-medium">ประเภทไฟล์ที่รับ</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {CATEGORIES.map((category) => {
                const id = `${item.id}-${category}`;
                return (
                  <div key={category} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      checked={item.accept.includes(category)}
                      disabled={readOnly}
                      onCheckedChange={(checked) =>
                        patch(item.id, {
                          accept: checked
                            ? category === "any" ? ["any"] : [...item.accept.filter((c) => c !== "any"), category]
                            : item.accept.filter((c) => c !== category),
                        })
                      }
                    />
                    <Label htmlFor={id} className="font-normal">{FILE_CATEGORIES[category].label}</Label>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <FormField label="ขนาดสูงสุดต่อไฟล์ (MB)" className="w-44">
              {(control) => <NumberInput {...control} value={item.maxSizeMb} min={1} disabled={readOnly} onChange={(v) => patch(item.id, { maxSizeMb: v ?? 10 })} />}
            </FormField>
            <div className="flex h-9 items-center gap-2">
              <Switch id={`${item.id}-req`} checked={item.required} disabled={readOnly} onCheckedChange={(required) => patch(item.id, { required })} />
              <Label htmlFor={`${item.id}-req`}>จำเป็นต้องแนบ</Label>
            </div>
            <div className="flex h-9 items-center gap-2">
              <Switch id={`${item.id}-multi`} checked={item.multiple} disabled={readOnly} onCheckedChange={(multiple) => patch(item.id, { multiple })} />
              <Label htmlFor={`${item.id}-multi`}>แนบได้หลายไฟล์</Label>
            </div>
          </div>
        </fieldset>
      ))}
      <Button variant="outline" disabled={readOnly} onClick={() => onChange({ evidence: [...evidence, createEvidence(`เอกสารหลักฐาน ${evidence.length + 1}`)] })}>
        <Plus /> เพิ่มเอกสารหลักฐาน
      </Button>
      <TextAreaField label="คำแนะนำในการแนบหลักฐาน" value={instructions} readOnly={readOnly} onChange={(evidenceInstructions) => onChange({ evidenceInstructions })} />
    </div>
  );
}
