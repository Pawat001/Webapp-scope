import type { AssessmentNode } from "@/domain/types";
import { fileRuleForField, isFileField } from "@/domain/validation";
import type { UploadSlot } from "./file-uploader";

/** Every place files can be attached on a criterion: evidence documents first, then file-type fields. */
export function uploadSlots(node: Pick<AssessmentNode, "evidence" | "fields">): UploadSlot[] {
  const evidence = node.evidence.map((e) => ({
    id: e.id, label: e.label, description: e.description, required: e.required, multiple: e.multiple, accept: e.accept, maxSizeMb: e.maxSizeMb,
  }));
  const fields = node.fields
    .filter((f) => f.visible && isFileField(f.type))
    .map((f) => ({ id: f.id, label: f.label, description: f.description || f.helpText, required: f.required, ...fileRuleForField(f) }));
  return [...evidence, ...fields];
}
