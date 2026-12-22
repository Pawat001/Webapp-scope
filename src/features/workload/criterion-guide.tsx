import { ChevronRight, Info } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatScore } from "@/domain/scoring";
import type { AssessmentNode } from "@/domain/types";
import type { PersonnelWorkloadCriterion } from "@/services";

/** Instructions and scoring conditions of a criterion, hidden until the reader asks for them. */
export function CriterionGuide({
  node,
  forReviewer = false,
}: {
  node: AssessmentNode | PersonnelWorkloadCriterion;
  forReviewer?: boolean;
}) {
  const { notes } = node;
  const scoring = "scoring" in node ? node.scoring : null;
  const items: [string, string][] = [
    ["คำแนะนำในการกรอก", notes.instructions],
    ...("scoring" in node
      ? ([["เงื่อนไขการประเมิน", node.notes.conditions], ["เงื่อนไขการให้คะแนน", node.scoring.conditions]] as [string, string][])
      : []),
    ["ช่วงเวลาที่นับผลงาน", notes.validity],
    ["คำอธิบายเพิ่มเติม", notes.explanation],
    ["หมายเหตุ", notes.notes],
    ["การแนบหลักฐาน", node.evidenceInstructions],
    ...(forReviewer && "scoring" in node
      ? ([["ข้อสังเกตสำหรับผู้ตรวจ", node.notes.remarks]] as [string, string][])
      : []),
  ].filter((item): item is [string, string] => Boolean(item[1]));
  const levels =
    scoring?.mode === "options"
      ? scoring.options.map((o) => `${o.label} = ${formatScore(o.score)} คะแนน`)
      : scoring?.mode === "contributor"
        ? [`ผู้ดำเนินการหลัก = ${formatScore(scoring.mainScore)} คะแนน`, `ผู้ร่วมดำเนินการ = ${formatScore(scoring.coScore)} คะแนน`]
        : scoring?.mode === "range"
          ? scoring.ranges.map((r) => `${r.label || `${r.from}–${r.to}`} = ${formatScore(r.score)} คะแนน`)
          : [];
  if (items.length === 0 && levels.length === 0) return null;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary">
        <Info className="size-4" aria-hidden />
        {scoring ? "คำแนะนำและเงื่อนไขการให้คะแนน" : "คำแนะนำในการกรอก"}
        <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <dl className="mt-2 grid gap-x-6 gap-y-2 rounded-md bg-muted/60 p-3 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
          {levels.length > 0 && (
            <>
              <dt className="font-medium">ระดับคะแนน</dt>
              <dd><ul className="tabular space-y-0.5">{levels.map((l) => <li key={l}>{l}</li>)}</ul></dd>
            </>
          )}
          {items.map(([label, text]) => (
            <div key={label} className="contents">
              <dt className="font-medium">{label}</dt>
              <dd className="whitespace-pre-line text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  );
}
