import { FormField, NumberInput } from "@/components/common/form-field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { formatScore } from "@/domain/scoring";
import type { AssessmentNode, EntryScoreInput } from "@/domain/types";

interface Props {
  node: AssessmentNode;
  value: EntryScoreInput;
  score: number;
  error: string | null;
  onChange: (value: EntryScoreInput) => void;
}

/** Score entry driven entirely by the criterion's scoring configuration. */
export function ScoreInput({ node, value, score, error, onChange }: Props) {
  const { scoring } = node;
  if (scoring.mode === "none") return null;
  const multiplier = node.fields.find((f) => f.id === scoring.multiplierFieldId);
  const source = node.fields.find((f) => f.id === scoring.sourceFieldId);

  return (
    <div className="rounded-md border border-primary/20 bg-primary-soft/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {scoring.mode === "options" && (
            <FormField label="ระดับคะแนน" required error={error}>
              {(c) => (
                <RadioGroup {...c} value={value.optionId ?? ""} onValueChange={(optionId) => onChange({ ...value, optionId })} className="gap-2">
                  {scoring.options.map((o) => (
                    <div key={o.id} className="flex items-start gap-2.5 rounded-md border bg-card px-3 py-2">
                      <RadioGroupItem value={o.id} id={`${c.id}-${o.id}`} className="mt-1" />
                      <Label htmlFor={`${c.id}-${o.id}`} className="flex-1 font-normal leading-snug">
                        <span className="font-medium">{o.label}</span>
                        <span className="tabular ml-2 text-primary">{formatScore(o.score)} คะแนน</span>
                        {o.description && <span className="block text-xs text-muted-foreground">{o.description}</span>}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              )}
            </FormField>
          )}
          {scoring.mode === "contributor" && (
            <FormField label="บทบาทของท่านในผลงานนี้" required error={error}>
              {(c) => (
                <RadioGroup {...c} value={value.contributorRole ?? ""} onValueChange={(role) => onChange({ ...value, contributorRole: role as "main" | "co" })} className="flex flex-wrap gap-2">
                  {([["main", "ผู้ดำเนินการหลัก", scoring.mainScore], ["co", "ผู้ร่วมดำเนินการ", scoring.coScore]] as const).map(([role, label, points]) => (
                    <div key={role} className="flex items-center gap-2.5 rounded-md border bg-card px-3 py-2">
                      <RadioGroupItem value={role} id={`${c.id}-${role}`} />
                      <Label htmlFor={`${c.id}-${role}`} className="font-normal">
                        <span className="font-medium">{label}</span>
                        <span className="tabular ml-2 text-primary">{formatScore(points)} คะแนน</span>
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              )}
            </FormField>
          )}
          {scoring.mode === "manual" && (
            <FormField label="คะแนนที่เสนอ" required help={`กรอกได้ตั้งแต่ ${scoring.min} ถึง ${scoring.max} คะแนน`} error={error} className="max-w-48">
              {(c) => <NumberInput {...c} value={value.manual} min={scoring.min} max={scoring.max} onChange={(manual) => onChange({ ...value, manual })} />}
            </FormField>
          )}
          {scoring.mode === "range" && (
            <div>
              <p className="text-sm font-medium">คะแนนคำนวณจาก “{source?.label ?? "ช่องตัวเลข"}”</p>
              <ul className="mt-1.5 space-y-0.5 text-sm text-muted-foreground">
                {scoring.ranges.map((r) => (
                  <li key={r.id} className="tabular">{r.label || `${r.from}–${r.to}`} → {formatScore(r.score)} คะแนน</li>
                ))}
              </ul>
            </div>
          )}
          {multiplier && <p className="mt-2 text-xs text-muted-foreground">คะแนนจะถูกคูณด้วย “{multiplier.label}”</p>}
          {scoring.conditions && <p className="mt-2 text-xs text-muted-foreground">{scoring.conditions}</p>}
        </div>
        <div className="shrink-0 text-right" aria-live="polite">
          <p className="text-xs text-muted-foreground">คะแนนของรายการนี้</p>
          <p className="tabular text-2xl font-semibold text-primary">{formatScore(score)}</p>
        </div>
      </div>
    </div>
  );
}
