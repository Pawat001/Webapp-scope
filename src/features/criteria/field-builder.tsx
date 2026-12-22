import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, EyeOff, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { FormField, NumberInput } from "@/components/common/form-field";
import { EmptyState } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createField, newId } from "@/domain/factories";
import { FIELD_TYPES, fieldTypeLabel, hasNumericLimits, hasOptions, hasTextLimits } from "@/domain/field-types";
import type { AssessmentField, FieldType, Id } from "@/domain/types";
import { isFileField } from "@/domain/validation";
import { ListPlus } from "lucide-react";

interface Props {
  fields: AssessmentField[];
  readOnly: boolean;
  onChange: (fields: AssessmentField[]) => void;
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

function OptionsEditor({ field, readOnly, onChange }: { field: AssessmentField; readOnly: boolean; onChange: (patch: Partial<AssessmentField>) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">ตัวเลือก</legend>
      {field.options.map((option, index) => (
        <div key={option.id} className="flex items-center gap-1.5">
          <Input
            value={option.label}
            disabled={readOnly}
            aria-label={`ตัวเลือกที่ ${index + 1}`}
            onChange={(event) =>
              onChange({ options: field.options.map((o) => (o.id === option.id ? { ...o, label: event.target.value } : o)) })
            }
          />
          <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={readOnly || index === 0} aria-label="เลื่อนตัวเลือกขึ้น" onClick={() => onChange({ options: move(field.options, index, index - 1) })}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={readOnly || index === field.options.length - 1} aria-label="เลื่อนตัวเลือกลง" onClick={() => onChange({ options: move(field.options, index, index + 1) })}>
            <ArrowDown />
          </Button>
          <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={readOnly} aria-label={`ลบตัวเลือก ${option.label}`} onClick={() => onChange({ options: field.options.filter((o) => o.id !== option.id) })}>
            <X />
          </Button>
        </div>
      ))}
      {field.options.length === 0 && <p className="text-xs text-destructive">ยังไม่มีตัวเลือก บุคลากรจะไม่สามารถเลือกได้</p>}
      <Button
        variant="outline"
        size="sm"
        disabled={readOnly}
        onClick={() => onChange({ options: [...field.options, { id: newId("opt"), label: `ตัวเลือก ${field.options.length + 1}` }] })}
      >
        <Plus /> เพิ่มตัวเลือก
      </Button>
    </fieldset>
  );
}

function FieldSettings({ field, readOnly, onChange }: { field: AssessmentField; readOnly: boolean; onChange: (patch: Partial<AssessmentField>) => void }) {
  const file = isFileField(field.type);
  return (
    <div className="grid gap-4 border-t bg-muted/30 p-4 sm:grid-cols-2">
      <FormField label="ชื่อช่องข้อมูล" required>
        {(control) => <Input {...control} value={field.label} disabled={readOnly} onChange={(e) => onChange({ label: e.target.value })} />}
      </FormField>
      <FormField label="ชนิดของช่องข้อมูล">
        {(control) => (
          <Select
            value={field.type}
            disabled={readOnly}
            onValueChange={(value) => {
              const type = value as FieldType;
              onChange({
                type,
                defaultValue: "",
                options: hasOptions(type) ? (field.options.length ? field.options : createField(type, "").options) : [],
              });
            }}
          >
            <SelectTrigger {...control}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FIELD_TYPES.map((t) => (
                <SelectItem key={t.type} value={t.type}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label="คำอธิบาย" help="แสดงใต้ชื่อช่องข้อมูล" className="sm:col-span-2">
        {(control) => <Input {...control} value={field.description} disabled={readOnly} onChange={(e) => onChange({ description: e.target.value })} />}
      </FormField>
      {!file && field.type !== "checkbox" && !hasOptions(field.type) && field.type !== "date" && field.type !== "daterange" && (
        <FormField label="ข้อความตัวอย่างในช่อง">
          {(control) => <Input {...control} value={field.placeholder} disabled={readOnly} onChange={(e) => onChange({ placeholder: e.target.value })} />}
        </FormField>
      )}
      <FormField label="ข้อความช่วยเหลือ" help="แสดงใต้ช่องกรอก">
        {(control) => <Input {...control} value={field.helpText} disabled={readOnly} onChange={(e) => onChange({ helpText: e.target.value })} />}
      </FormField>
      {!file && field.type !== "daterange" && field.type !== "multiselect" && (
        <FormField
          label="ค่าเริ่มต้น"
          help={field.type === "checkbox" ? undefined : hasOptions(field.type) ? "พิมพ์ชื่อตัวเลือกให้ตรงกัน" : undefined}
        >
          {(control) =>
            field.type === "checkbox" ? (
              <div className="flex h-9 items-center gap-2">
                <Switch {...control} checked={field.defaultValue === "true"} disabled={readOnly} onCheckedChange={(v) => onChange({ defaultValue: v ? "true" : "" })} />
                <span className="text-sm text-muted-foreground">ทำเครื่องหมายไว้ล่วงหน้า</span>
              </div>
            ) : (
              <Input
                {...control}
                type={hasNumericLimits(field.type) ? "number" : field.type === "date" ? "date" : "text"}
                value={field.defaultValue}
                disabled={readOnly}
                onChange={(e) => onChange({ defaultValue: e.target.value })}
              />
            )
          }
        </FormField>
      )}
      {hasNumericLimits(field.type) && (
        <>
          <FormField label="ค่าต่ำสุด">
            {(control) => <NumberInput {...control} value={field.min} disabled={readOnly} onChange={(min) => onChange({ min })} />}
          </FormField>
          <FormField label="ค่าสูงสุด" error={field.min !== null && field.max !== null && field.max < field.min ? "ค่าสูงสุดต้องไม่น้อยกว่าค่าต่ำสุด" : null}>
            {(control) => <NumberInput {...control} value={field.max} disabled={readOnly} onChange={(max) => onChange({ max })} />}
          </FormField>
        </>
      )}
      {hasTextLimits(field.type) && (
        <FormField label="จำนวนตัวอักษรสูงสุด">
          {(control) => <NumberInput {...control} value={field.maxLength} min={1} step={1} disabled={readOnly} onChange={(maxLength) => onChange({ maxLength })} />}
        </FormField>
      )}
      {file && (
        <FormField label="ขนาดไฟล์สูงสุด (MB)" help="เว้นว่างไว้เพื่อใช้ค่า 10 MB">
          {(control) => <NumberInput {...control} value={field.max} min={1} disabled={readOnly} onChange={(max) => onChange({ max })} />}
        </FormField>
      )}
      {hasOptions(field.type) && (
        <div className="sm:col-span-2">
          <OptionsEditor field={field} readOnly={readOnly} onChange={onChange} />
        </div>
      )}
      <div className="flex flex-wrap gap-x-8 gap-y-3 sm:col-span-2">
        <div className="flex items-center gap-2">
          <Switch id={`${field.id}-req`} checked={field.required} disabled={readOnly} onCheckedChange={(required) => onChange({ required })} />
          <Label htmlFor={`${field.id}-req`}>จำเป็นต้องกรอก</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id={`${field.id}-vis`} checked={field.visible} disabled={readOnly} onCheckedChange={(visible) => onChange({ visible })} />
          <Label htmlFor={`${field.id}-vis`}>แสดงในแบบฟอร์ม</Label>
        </div>
      </div>
    </div>
  );
}

export function FieldBuilder({ fields, readOnly, onChange }: Props) {
  const [openId, setOpenId] = useState<Id | null>(null);
  const patch = (id: Id, change: Partial<AssessmentField>) => onChange(fields.map((f) => (f.id === id ? { ...f, ...change } : f)));
  const add = (type: FieldType) => {
    const field = createField(type, fieldTypeLabel(type));
    onChange([...fields, field]);
    setOpenId(field.id);
  };

  return (
    <div className="space-y-3">
      {fields.length === 0 ? (
        <div className="rounded-md border border-dashed">
          <EmptyState icon={ListPlus} title="ยังไม่มีช่องข้อมูล" description="เพิ่มช่องข้อมูลที่ต้องการให้บุคลากรกรอกสำหรับเกณฑ์นี้" className="py-8" />
        </div>
      ) : (
        <ol className="overflow-hidden rounded-md border">
          {fields.map((field, index) => {
            const open = openId === field.id;
            return (
              <li key={field.id} className="border-b last:border-b-0">
                <div className="flex items-center gap-1 px-2 py-1.5">
                  <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-expanded={open} aria-label={`${open ? "ซ่อน" : "แสดง"}การตั้งค่าของ ${field.label}`} onClick={() => setOpenId(open ? null : field.id)}>
                    {open ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenId(open ? null : field.id)}>
                    <span className="block truncate text-sm font-medium">
                      {field.label || "(ยังไม่ได้ตั้งชื่อ)"}
                      {field.required && <span className="ml-1 text-destructive" aria-label="จำเป็น">*</span>}
                    </span>
                    <span className="block text-xs text-muted-foreground">{fieldTypeLabel(field.type)}</span>
                  </button>
                  {!field.visible && <EyeOff className="size-4 shrink-0 text-muted-foreground" aria-label="ซ่อนจากแบบฟอร์ม" />}
                  <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={readOnly || index === 0} aria-label={`เลื่อน ${field.label} ขึ้น`} onClick={() => onChange(move(fields, index, index - 1))}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={readOnly || index === fields.length - 1} aria-label={`เลื่อน ${field.label} ลง`} onClick={() => onChange(move(fields, index, index + 1))}>
                    <ArrowDown />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-8 shrink-0 text-destructive hover:text-destructive" disabled={readOnly} aria-label={`ลบช่อง ${field.label}`} onClick={() => onChange(fields.filter((f) => f.id !== field.id))}>
                    <Trash2 />
                  </Button>
                </div>
                {open && <FieldSettings field={field} readOnly={readOnly} onChange={(change) => patch(field.id, change)} />}
              </li>
            );
          })}
        </ol>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={readOnly}>
            <Plus /> เพิ่มช่องข้อมูล
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
          {FIELD_TYPES.map((t) => (
            <DropdownMenuItem key={t.type} onSelect={() => add(t.type)} className="flex-col items-start gap-0">
              <span className="text-sm">{t.label}</span>
              <span className="text-xs text-muted-foreground">{t.hint}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function TextAreaField({ label, value, help, readOnly, onChange }: { label: string; value: string; help?: string; readOnly: boolean; onChange: (value: string) => void }) {
  return (
    <FormField label={label} help={help}>
      {(control) => <Textarea {...control} rows={2} value={value} disabled={readOnly} onChange={(e) => onChange(e.target.value)} />}
    </FormField>
  );
}
