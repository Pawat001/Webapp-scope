import type {
  AssessmentField,
  AssessmentNode,
  EntryReview,
  EntryScoreInput,
  EvidenceRequirement,
  FieldType,
  Id,
  NodeNotes,
  ScoringConfig,
} from "./types";

export function newId(prefix: string): Id {
  const raw =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${raw}`;
}

export function emptyScoring(): ScoringConfig {
  return {
    mode: "none",
    min: 0,
    max: 10,
    options: [],
    mainScore: 0,
    coScore: 0,
    sourceFieldId: null,
    ranges: [],
    multiplierFieldId: null,
    cap: null,
    conditions: "",
  };
}

export function emptyNotes(): NodeNotes {
  return { instructions: "", notes: "", conditions: "", validity: "", remarks: "", explanation: "" };
}

export function createNode(versionId: Id, parentId: Id | null, title: string): AssessmentNode {
  return {
    id: newId("node"),
    versionId,
    parentId,
    order: Number.MAX_SAFE_INTEGER,
    title,
    description: "",
    status: "active",
    acceptsEntries: false,
    allowMultipleEntries: true,
    fields: [],
    scoring: emptyScoring(),
    evidence: [],
    evidenceInstructions: "",
    notes: emptyNotes(),
  };
}

export function createField(type: FieldType, label: string): AssessmentField {
  const needsOptions = type === "select" || type === "multiselect" || type === "radio";
  return {
    id: newId("fld"),
    type,
    label,
    description: "",
    placeholder: "",
    helpText: "",
    required: false,
    visible: true,
    defaultValue: "",
    options: needsOptions
      ? [
          { id: newId("opt"), label: "ตัวเลือก 1" },
          { id: newId("opt"), label: "ตัวเลือก 2" },
        ]
      : [],
    min: null,
    max: null,
    maxLength: null,
  };
}

export function createEvidence(label: string): EvidenceRequirement {
  return {
    id: newId("evd"),
    label,
    description: "",
    required: true,
    multiple: true,
    accept: ["pdf", "image"],
    maxSizeMb: 10,
  };
}

export function emptyScoreInput(): EntryScoreInput {
  return { optionId: null, contributorRole: null, manual: null };
}

export function pendingReview(): EntryReview {
  return { decision: "pending", approvedScore: null, comment: "", reviewerId: null, decidedAt: null };
}
