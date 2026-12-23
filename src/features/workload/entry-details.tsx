import type { AssessmentNode, Attachment, WorkEntry, WorkloadEntry } from "@/domain/types";
import type { PersonnelEvidenceAssessment, PersonnelWorkloadCriterion } from "@/services";
import { dataFields, displayValue } from "./entry-helpers";
import { FileUploader } from "./file-uploader";
import { uploadSlots } from "./slots";

const noop = async () => true;

export function scoreChoiceLabel(node: AssessmentNode, entry: WorkEntry): string | null {
  const { scoring } = node;
  if (scoring.mode === "options")
    return scoring.options.find((o) => o.id === entry.scoreInput.optionId)?.label ?? "ยังไม่ได้เลือก";
  if (scoring.mode === "contributor")
    return entry.scoreInput.contributorRole === "main"
      ? "ผู้ดำเนินการหลัก"
      : entry.scoreInput.contributorRole === "co"
        ? "ผู้ร่วมดำเนินการ"
        : "ยังไม่ได้เลือก";
  if (scoring.mode === "manual") return "กรอกคะแนนเอง";
  if (scoring.mode === "range") return "คำนวณจากช่วงตัวเลข";
  return null;
}

/** Read-only view of what staff submitted for one entry. Used by Admin reviewers and for sent assessments. */
export function EntryDetails({
  node,
  entry,
  evidenceAssessments,
  onPreview,
}: {
  node: AssessmentNode | PersonnelWorkloadCriterion;
  entry: WorkEntry | WorkloadEntry;
  evidenceAssessments?: PersonnelEvidenceAssessment[];
  onPreview: (attachment: Attachment) => void;
}) {
  const slots = uploadSlots(node);
  const choice =
    "scoreInput" in entry && "scoring" in node ? scoreChoiceLabel(node, entry) : null;
  return (
    <div className="space-y-5">
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {dataFields(node).map((field) => {
          const text = displayValue(field, entry.values[field.id]);
          return (
            <div
              key={field.id}
              className={
                field.type === "textarea" || field.type === "notes" ? "sm:col-span-2" : undefined
              }
            >
              <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
              <dd className="whitespace-pre-line break-words text-sm">
                {field.type === "url" && text !== "—" ? (
                  <a
                    href={text}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline underline-offset-2"
                  >
                    {text}
                  </a>
                ) : (
                  text
                )}
              </dd>
            </div>
          );
        })}
        {choice && (
          <div>
            <dt className="text-xs font-medium text-muted-foreground">การให้คะแนนที่เลือก</dt>
            <dd className="text-sm">{choice}</dd>
          </div>
        )}
        {entry.note && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground">หมายเหตุจากบุคลากร</dt>
            <dd className="whitespace-pre-line text-sm">{entry.note}</dd>
          </div>
        )}
      </dl>
      {slots.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm font-semibold">เอกสารหลักฐาน</p>
          {slots.map((slot) => (
            <FileUploader
              key={slot.id}
              entryId={entry.id}
              slot={slot}
              attachments={entry.attachments}
              evidenceAssessments={evidenceAssessments ?? []}
              editable={false}
              beforeChange={noop}
              onAttachments={() => undefined}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
    </div>
  );
}
