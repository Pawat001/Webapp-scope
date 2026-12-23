import { FormField } from "@/components/common/form-field";
import { Textarea } from "@/components/ui/textarea";
import type { Attachment, WorkloadEntry } from "@/domain/types";
import type { PersonnelEvidenceAssessment, PersonnelWorkloadCriterion } from "@/services";
import { validateWorkloadEntry } from "@/domain/validation";
import { DynamicField } from "./dynamic-field";
import { dataFields } from "./entry-helpers";
import { FileUploader } from "./file-uploader";
import { uploadSlots } from "./slots";
import type { EntryEditor } from "./use-entry-editor";

interface Props {
  node: PersonnelWorkloadCriterion;
  entry: WorkloadEntry;
  evidenceAssessments: PersonnelEvidenceAssessment[];
  showErrors: boolean;
  editor: EntryEditor;
  onPreview: (attachment: Attachment) => void;
}

/** Editable form for one workload entry, generated from the criterion's configuration. */
export function EntryForm({ node, entry, evidenceAssessments, showErrors, editor, onPreview }: Props) {
  const issues = validateWorkloadEntry(node, entry);
  const slots = uploadSlots(node);
  const fields = dataFields(node);
  return (
    <div className="space-y-6">
      {fields.length > 0 && (
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {fields.map((field) => (
            <DynamicField
              key={field.id}
              field={field}
              value={entry.values[field.id]}
              error={showErrors ? issues.fields[field.id] : null}
              onChange={(value) =>
                editor.patchEntry(entry, { values: { ...entry.values, [field.id]: value } })
              }
            />
          ))}
        </div>
      )}
      {slots.length > 0 && (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold">เอกสารหลักฐาน</p>
            {node.evidenceInstructions && (
              <p className="text-xs text-muted-foreground">{node.evidenceInstructions}</p>
            )}
          </div>
          {slots.map((slot) => (
            <FileUploader
              key={slot.id}
              entryId={entry.id}
              slot={slot}
              attachments={entry.attachments}
              evidenceAssessments={evidenceAssessments}
              editable
              error={showErrors ? (issues.evidence[slot.id] ?? issues.fields[slot.id]) : undefined}
              beforeChange={editor.flush}
              onAttachments={(attachments) => editor.setAttachments(entry.id, attachments)}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
      <FormField label="หมายเหตุถึงผู้ตรวจ" help="ไม่บังคับ">
        {(c) => (
          <Textarea
            {...c}
            rows={2}
            value={entry.note}
            onChange={(e) => editor.patchEntry(entry, { note: e.target.value })}
          />
        )}
      </FormField>
    </div>
  );
}
