import { Plus, X } from "lucide-react";
import { FormField, NumberInput } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { newId } from "@/domain/factories";
import type { AssessmentField, ScoringConfig, ScoringMode } from "@/domain/types";
import { TextAreaField } from "./field-builder";

const MODES: { mode: ScoringMode; label: string; hint: string }[] = [
  { mode: "none", label: "ไม่คิดคะแนน", hint: "เก็บข้อมูลอย่างเดียว" },
  { mode: "options", label: "เลือกจากระดับคะแนนที่กำหนด", hint: "บุคลากรเลือกหนึ่งระดับ" },
  { mode: "contributor", label: "ตามบทบาท (ผู้ดำเนินการหลัก / ผู้ร่วม)", hint: "คะแนนต่างกันตามบทบาท" },
  { mode: "manual", label: "บุคลากรกรอกคะแนนเอง", hint: "อยู่ในช่วงต่ำสุด–สูงสุดที่กำหนด" },
  { mode: "range", label: "คำนวณจากช่วงของตัวเลข", hint: "เช่น จำนวนชั่วโมง" },
];

const NONE = "__none__";

interface Props {
  scoring: ScoringConfig;
  fields: AssessmentField[];
  acceptsEntries: boolean;
  readOnly: boolean;
  onChange: (scoring: ScoringConfig) => void;
}

export function ScoringEditor({ scoring, fields, acceptsEntries, readOnly, onChange }: Props) {
  const set = (patch: Partial<ScoringConfig>) => onChange({ ...scoring, ...patch });
  const numberFields = fields.filter((f) => f.type === "number" || f.type === "score");

  return (
    <div className="space-y-5">
      {acceptsEntries ? (
        <FormField label="วิธีให้คะแนนของแต่ละรายการ" help={MODES.find((m) => m.mode === scoring.mode)?.hint}>
          {(control) => (
            <Select value={scoring.mode} disabled={readOnly} onValueChange={(mode) => set({ mode: mode as ScoringMode })}>
              <SelectTrigger {...control}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((m) => (
                  <SelectItem key={m.mode} value={m.mode}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      ) : (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          หัวข้อนี้เป็นหัวข้อจัดกลุ่ม คะแนนมาจากผลรวมของเกณฑ์ย่อย ท่านกำหนดคะแนนรวมสูงสุดได้ด้านล่าง
        </p>
      )}

      {acceptsEntries && scoring.mode === "options" && (
        <div className="space-y-2">
          <p className="text-sm font-medium">ระดับคะแนน</p>
          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>ชื่อระดับ</TableHead>
                  <TableHead className="w-24">คะแนน</TableHead>
                  <TableHead>คำอธิบาย (ไม่บังคับ)</TableHead>
                  <TableHead className="w-10"><span className="sr-only">ลบ</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoring.options.map((option) => {
                  const patch = (change: Partial<typeof option>) => set({ options: scoring.options.map((o) => (o.id === option.id ? { ...o, ...change } : o)) });
                  return (
                    <TableRow key={option.id} className="hover:bg-transparent">
                      <TableCell className="p-1.5"><Input value={option.label} disabled={readOnly} aria-label="ชื่อระดับคะแนน" onChange={(e) => patch({ label: e.target.value })} /></TableCell>
                      <TableCell className="p-1.5"><NumberInput value={option.score} disabled={readOnly} aria-label="คะแนน" onChange={(v) => patch({ score: v ?? 0 })} /></TableCell>
                      <TableCell className="p-1.5"><Input value={option.description} disabled={readOnly} aria-label="คำอธิบายระดับคะแนน" onChange={(e) => patch({ description: e.target.value })} /></TableCell>
                      <TableCell className="p-1.5">
                        <Button variant="ghost" size="icon" className="size-8" disabled={readOnly} aria-label={`ลบระดับ ${option.label}`} onClick={() => set({ options: scoring.options.filter((o) => o.id !== option.id) })}><X /></Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {scoring.options.length === 0 && (
                  <TableRow className="hover:bg-transparent"><TableCell colSpan={4} className="py-5 text-center text-sm text-muted-foreground">ยังไม่มีระดับคะแนน</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Button variant="outline" size="sm" disabled={readOnly} onClick={() => set({ options: [...scoring.options, { id: newId("so"), label: `ระดับ ${scoring.options.length + 1}`, score: 0, description: "" }] })}>
            <Plus /> เพิ่มระดับคะแนน
          </Button>
        </div>
      )}

      {acceptsEntries && scoring.mode === "contributor" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="คะแนนผู้ดำเนินการหลัก">
            {(control) => <NumberInput {...control} value={scoring.mainScore} min={0} disabled={readOnly} onChange={(v) => set({ mainScore: v ?? 0 })} />}
          </FormField>
          <FormField label="คะแนนผู้ร่วมดำเนินการ">
            {(control) => <NumberInput {...control} value={scoring.coScore} min={0} disabled={readOnly} onChange={(v) => set({ coScore: v ?? 0 })} />}
          </FormField>
        </div>
      )}

      {acceptsEntries && scoring.mode === "manual" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="คะแนนต่ำสุด">
            {(control) => <NumberInput {...control} value={scoring.min} disabled={readOnly} onChange={(v) => set({ min: v ?? 0 })} />}
          </FormField>
          <FormField label="คะแนนสูงสุด" error={scoring.max < scoring.min ? "คะแนนสูงสุดต้องไม่น้อยกว่าคะแนนต่ำสุด" : null}>
            {(control) => <NumberInput {...control} value={scoring.max} disabled={readOnly} onChange={(v) => set({ max: v ?? 0 })} />}
          </FormField>
        </div>
      )}

      {acceptsEntries && scoring.mode === "range" && (
        <div className="space-y-3">
          <FormField label="ใช้ตัวเลขจากช่องข้อมูล" error={numberFields.length === 0 ? "ยังไม่มีช่องข้อมูลชนิดตัวเลข กรุณาเพิ่มในแท็บ “ช่องข้อมูล” ก่อน" : scoring.sourceFieldId === null ? "กรุณาเลือกช่องข้อมูล" : null}>
            {(control) => (
              <Select value={scoring.sourceFieldId ?? NONE} disabled={readOnly || numberFields.length === 0} onValueChange={(v) => set({ sourceFieldId: v === NONE ? null : v })}>
                <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>— ยังไม่ได้เลือก —</SelectItem>
                  {numberFields.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="w-24">ตั้งแต่</TableHead>
                  <TableHead className="w-24">ถึง</TableHead>
                  <TableHead className="w-24">คะแนน</TableHead>
                  <TableHead>คำอธิบาย</TableHead>
                  <TableHead className="w-10"><span className="sr-only">ลบ</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoring.ranges.map((range) => {
                  const patch = (change: Partial<typeof range>) => set({ ranges: scoring.ranges.map((r) => (r.id === range.id ? { ...r, ...change } : r)) });
                  return (
                    <TableRow key={range.id} className="hover:bg-transparent">
                      <TableCell className="p-1.5"><NumberInput value={range.from} disabled={readOnly} aria-label="ตั้งแต่" onChange={(v) => patch({ from: v ?? 0 })} /></TableCell>
                      <TableCell className="p-1.5"><NumberInput value={range.to} disabled={readOnly} aria-label="ถึง" onChange={(v) => patch({ to: v ?? 0 })} /></TableCell>
                      <TableCell className="p-1.5"><NumberInput value={range.score} disabled={readOnly} aria-label="คะแนน" onChange={(v) => patch({ score: v ?? 0 })} /></TableCell>
                      <TableCell className="p-1.5"><Input value={range.label} disabled={readOnly} aria-label="คำอธิบายช่วง" onChange={(e) => patch({ label: e.target.value })} /></TableCell>
                      <TableCell className="p-1.5"><Button variant="ghost" size="icon" className="size-8" disabled={readOnly} aria-label="ลบช่วงคะแนน" onClick={() => set({ ranges: scoring.ranges.filter((r) => r.id !== range.id) })}><X /></Button></TableCell>
                    </TableRow>
                  );
                })}
                {scoring.ranges.length === 0 && (
                  <TableRow className="hover:bg-transparent"><TableCell colSpan={5} className="py-5 text-center text-sm text-muted-foreground">ยังไม่มีช่วงคะแนน</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Button variant="outline" size="sm" disabled={readOnly} onClick={() => set({ ranges: [...scoring.ranges, { id: newId("sr"), from: 0, to: 0, score: 0, label: "" }] })}>
            <Plus /> เพิ่มช่วงคะแนน
          </Button>
        </div>
      )}

      {acceptsEntries && scoring.mode !== "none" && (
        <FormField label="คูณคะแนนด้วยตัวเลขจากช่องข้อมูล" help="เช่น คะแนนต่อหน่วยกิต × จำนวนหน่วยกิต หากไม่ต้องการให้เลือก “ไม่คูณ”">
          {(control) => (
            <Select value={scoring.multiplierFieldId ?? NONE} disabled={readOnly} onValueChange={(v) => set({ multiplierFieldId: v === NONE ? null : v })}>
              <SelectTrigger {...control}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>ไม่คูณ</SelectItem>
                {numberFields.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </FormField>
      )}

      <FormField label="คะแนนรวมสูงสุดของหัวข้อนี้" help="รวมทุกรายการและเกณฑ์ย่อย เว้นว่างไว้หากไม่จำกัด">
        {(control) => <NumberInput {...control} value={scoring.cap} min={0} disabled={readOnly} placeholder="ไม่จำกัด" onChange={(cap) => set({ cap })} />}
      </FormField>
      <TextAreaField label="เงื่อนไขการให้คะแนน" help="แสดงให้บุคลากรและผู้ตรวจเห็น" value={scoring.conditions} readOnly={readOnly} onChange={(conditions) => set({ conditions })} />
    </div>
  );
}
