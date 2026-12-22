import type {
  AssessmentField,
  AssessmentNode,
  EvidenceRequirement,
  FieldType,
  FieldValue,
  FileCategory,
  WorkEntry,
} from "./types";

export const FILE_CATEGORIES: Record<FileCategory, { label: string; extensions: string[] }> = {
  pdf: { label: "PDF", extensions: ["pdf"] },
  image: { label: "รูปภาพ", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"] },
  word: { label: "Word", extensions: ["doc", "docx"] },
  excel: { label: "Excel", extensions: ["xls", "xlsx", "csv"] },
  powerpoint: { label: "PowerPoint", extensions: ["ppt", "pptx"] },
  any: { label: "ไฟล์ทุกประเภท", extensions: [] },
};

export const FILE_FIELD_TYPES: FieldType[] = ["file", "files", "image"];

export function isFileField(type: FieldType): boolean {
  return FILE_FIELD_TYPES.includes(type);
}

export function acceptedExtensions(accept: FileCategory[]): string[] {
  if (accept.length === 0 || accept.includes("any")) return [];
  return accept.flatMap((c) => FILE_CATEGORIES[c].extensions);
}

export function describeAccept(accept: FileCategory[]): string {
  if (accept.length === 0 || accept.includes("any")) return "ไฟล์ทุกประเภท";
  return accept.map((c) => FILE_CATEGORIES[c].label).join(", ");
}

export interface FileRule {
  accept: FileCategory[];
  maxSizeMb: number;
}

/** Returns a message when the file breaks the rule, otherwise null. */
export function validateFile(file: { name: string; size: number }, rule: FileRule): string | null {
  const extensions = acceptedExtensions(rule.accept);
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : "";
  if (extensions.length > 0 && !extensions.includes(ext)) {
    return `ไฟล์ "${file.name}" ไม่ใช่ประเภทที่รองรับ (รองรับ: ${describeAccept(rule.accept)})`;
  }
  if (file.size > rule.maxSizeMb * 1024 * 1024) {
    return `ไฟล์ "${file.name}" มีขนาดเกิน ${rule.maxSizeMb} MB`;
  }
  return null;
}

export function fileRuleForField(field: AssessmentField): FileRule & { multiple: boolean } {
  return {
    accept: field.type === "image" ? ["image"] : ["any"],
    maxSizeMb: field.max ?? 10,
    multiple: field.type === "files",
  };
}

function isEmpty(value: FieldValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (typeof value === "boolean") return !value;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return !value.from || !value.to;
  return false;
}

export function validateFieldValue(field: AssessmentField, value: FieldValue | undefined): string | null {
  if (isEmpty(value)) return field.required ? "กรุณากรอกข้อมูลนี้" : null;
  if ((field.type === "number" || field.type === "score") && typeof value === "number") {
    if (field.min !== null && value < field.min) return `ต้องไม่น้อยกว่า ${field.min}`;
    if (field.max !== null && value > field.max) return `ต้องไม่เกิน ${field.max}`;
  }
  if (typeof value === "string") {
    if (field.maxLength !== null && value.length > field.maxLength) {
      return `ต้องไม่เกิน ${field.maxLength} ตัวอักษร`;
    }
    if (field.type === "url" && !/^https?:\/\/\S+\.\S+/i.test(value.trim())) {
      return "กรุณากรอกลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://";
    }
  }
  if (typeof value === "object" && !Array.isArray(value) && value !== null && value.from > value.to) {
    return "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น";
  }
  return null;
}

export interface EntryIssues {
  fields: Record<string, string>;
  evidence: Record<string, string>;
  score: string | null;
  count: number;
}

function validateWorkloadFields(
  node: Pick<AssessmentNode, "fields" | "evidence">,
  entry: Pick<WorkEntry, "values" | "attachments">,
): Pick<EntryIssues, "fields" | "evidence"> {
  const fields: Record<string, string> = {};
  const evidence: Record<string, string> = {};
  for (const field of node.fields) {
    if (!field.visible || field.type === "score") continue;
    if (isFileField(field.type)) {
      if (field.required && !entry.attachments.some((a) => a.slotId === field.id)) {
        fields[field.id] = "กรุณาแนบไฟล์";
      }
      continue;
    }
    const message = validateFieldValue(field, entry.values[field.id]);
    if (message) fields[field.id] = message;
  }
  for (const requirement of node.evidence) {
    if (requirement.required && !entry.attachments.some((a) => a.slotId === requirement.id)) {
      evidence[requirement.id] = "จำเป็นต้องแนบเอกสารนี้";
    }
  }
  return { fields, evidence };
}

export function validateWorkloadEntry(
  node: Pick<AssessmentNode, "fields" | "evidence">,
  entry: Pick<WorkEntry, "values" | "attachments">,
): EntryIssues {
  const { fields, evidence } = validateWorkloadFields(node, entry);
  return {
    fields,
    evidence,
    score: null,
    count: Object.keys(fields).length + Object.keys(evidence).length,
  };
}

export function validateEntry(node: AssessmentNode, entry: WorkEntry): EntryIssues {
  const { fields, evidence } = validateWorkloadFields(node, entry);
  let score: string | null = null;
  const { scoring } = node;
  if (scoring.mode === "manual") {
    const manual = entry.scoreInput.manual;
    if (manual === null) score = "กรุณากรอกคะแนน";
    else if (manual < scoring.min || manual > scoring.max) {
      score = `คะแนนต้องอยู่ระหว่าง ${scoring.min} ถึง ${scoring.max}`;
    }
  } else if (scoring.mode === "options" && !scoring.options.some((o) => o.id === entry.scoreInput.optionId)) {
    score = "กรุณาเลือกระดับคะแนน";
  } else if (scoring.mode === "contributor" && entry.scoreInput.contributorRole === null) {
    score = "กรุณาเลือกบทบาทของท่านในผลงานนี้";
  }
  const count = Object.keys(fields).length + Object.keys(evidence).length + (score ? 1 : 0);
  return { fields, evidence, score, count };
}

export function evidenceRule(requirement: EvidenceRequirement): FileRule {
  return { accept: requirement.accept, maxSizeMb: requirement.maxSizeMb };
}
