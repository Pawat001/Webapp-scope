import { FormField, NumberInput } from "@/components/common/form-field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentField, FieldValue } from "@/domain/types";
import { cn } from "@/lib/utils";

interface Props {
  field: AssessmentField;
  value: FieldValue | undefined;
  error: string | null | undefined;
  onChange: (value: FieldValue) => void;
}

const WIDE: AssessmentField["type"][] = ["textarea", "notes", "multiselect", "radio", "daterange", "checkbox"];

/** Renders the right input for a field definition. Every field type is handled here, once. */
export function DynamicField({ field, value, error, onChange }: Props) {
  const shared = {
    label: field.label,
    required: field.required,
    description: field.description || undefined,
    help: field.helpText || undefined,
    error,
    className: cn(WIDE.includes(field.type) && "sm:col-span-2"),
  };
  const text = typeof value === "string" ? value : "";
  const placeholder = field.placeholder || undefined;

  switch (field.type) {
    case "text":
    case "url":
      return (
        <FormField {...shared}>
          {(c) => <Input {...c} type={field.type === "url" ? "url" : "text"} value={text} placeholder={placeholder} maxLength={field.maxLength ?? undefined} onChange={(e) => onChange(e.target.value)} />}
        </FormField>
      );
    case "textarea":
    case "notes":
      return (
        <FormField {...shared} help={shared.help ?? (field.maxLength ? `${text.length}/${field.maxLength} ตัวอักษร` : undefined)}>
          {(c) => <Textarea {...c} rows={field.type === "notes" ? 2 : 3} value={text} placeholder={placeholder} maxLength={field.maxLength ?? undefined} onChange={(e) => onChange(e.target.value)} />}
        </FormField>
      );
    case "number":
    case "score":
      return (
        <FormField {...shared}>
          {(c) => <NumberInput {...c} value={typeof value === "number" ? value : null} min={field.min ?? undefined} max={field.max ?? undefined} placeholder={placeholder} onChange={onChange} />}
        </FormField>
      );
    case "date":
      return (
        <FormField {...shared}>
          {(c) => <Input {...c} type="date" value={text} onChange={(e) => onChange(e.target.value)} />}
        </FormField>
      );
    case "daterange": {
      const range = value && typeof value === "object" && !Array.isArray(value) ? value : { from: "", to: "" };
      return (
        <FormField {...shared}>
          {(c) => (
            <div className="flex flex-wrap items-center gap-2">
              <Input {...c} type="date" className="w-44" value={range.from} aria-label={`${field.label} วันเริ่มต้น`} onChange={(e) => onChange({ ...range, from: e.target.value })} />
              <span className="text-sm text-muted-foreground">ถึง</span>
              <Input type="date" className="w-44" value={range.to} min={range.from || undefined} aria-label={`${field.label} วันสิ้นสุด`} aria-invalid={c["aria-invalid"]} onChange={(e) => onChange({ ...range, to: e.target.value })} />
            </div>
          )}
        </FormField>
      );
    }
    case "select":
      return (
        <FormField {...shared}>
          {(c) => (
            <Select value={text} onValueChange={onChange}>
              <SelectTrigger {...c}><SelectValue placeholder="เลือก" /></SelectTrigger>
              <SelectContent>{field.options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </FormField>
      );
    case "radio":
      return (
        <FormField {...shared}>
          {(c) => (
            <RadioGroup {...c} value={text} onValueChange={onChange} className="flex flex-wrap gap-x-6 gap-y-2">
              {field.options.map((o) => (
                <div key={o.id} className="flex items-center gap-2">
                  <RadioGroupItem value={o.id} id={`${c.id}-${o.id}`} />
                  <Label htmlFor={`${c.id}-${o.id}`} className="font-normal">{o.label}</Label>
                </div>
              ))}
            </RadioGroup>
          )}
        </FormField>
      );
    case "multiselect": {
      const picked = Array.isArray(value) ? value : [];
      return (
        <FormField {...shared}>
          {(c) => (
            <div id={c.id} role="group" aria-label={field.label} className="flex flex-wrap gap-x-6 gap-y-2">
              {field.options.map((o) => (
                <div key={o.id} className="flex items-center gap-2">
                  <Checkbox id={`${c.id}-${o.id}`} checked={picked.includes(o.id)} onCheckedChange={(on) => onChange(on ? [...picked, o.id] : picked.filter((id) => id !== o.id))} />
                  <Label htmlFor={`${c.id}-${o.id}`} className="font-normal">{o.label}</Label>
                </div>
              ))}
            </div>
          )}
        </FormField>
      );
    }
    case "checkbox":
      return (
        <div className={cn("space-y-1", shared.className)}>
          <div className="flex items-start gap-2">
            <Checkbox id={`cb-${field.id}`} className="mt-0.5" checked={value === true} aria-invalid={error ? true : undefined} onCheckedChange={(on) => onChange(on === true)} />
            <div>
              <Label htmlFor={`cb-${field.id}`}>
                {field.label}
                {field.required && <span className="ml-0.5 text-destructive" aria-hidden>*</span>}
              </Label>
              {(field.description || field.helpText) && <p className="text-xs text-muted-foreground">{field.description || field.helpText}</p>}
            </div>
          </div>
          {error && <p className="text-xs font-medium text-destructive">{error}</p>}
        </div>
      );
    case "file":
    case "files":
    case "image":
      return null; // File fields are rendered by the uploader, next to the evidence documents.
  }
}
