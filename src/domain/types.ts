/**
 * Domain model for the Academic Workload Assessment System.
 * These types are independent from UI and from any backend response format.
 */
export type Id = string;

export type Role = "admin" | "personnel";

export interface User {
  id: Id;
  name: string;
  email: string;
  role: Role;
  department: string;
  position: string;
}

export type PeriodStatus = "upcoming" | "open" | "closed";

export interface EvaluationPeriod {
  id: Id;
  name: string;
  startDate: string;
  endDate: string;
  status: PeriodStatus;
  /** Criteria version this period is assessed against. */
  versionId: Id;
}

export interface AssessmentVersion {
  id: Id;
  name: string;
  note: string;
  createdAt: string;
  basedOnVersionId: Id | null;
}

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "score"
  | "select"
  | "multiselect"
  | "date"
  | "daterange"
  | "checkbox"
  | "radio"
  | "file"
  | "files"
  | "image"
  | "url"
  | "notes";

export interface AssessmentOption {
  id: Id;
  label: string;
}

export interface AssessmentField {
  id: Id;
  type: FieldType;
  label: string;
  description: string;
  placeholder: string;
  helpText: string;
  required: boolean;
  visible: boolean;
  defaultValue: string;
  options: AssessmentOption[];
  min: number | null;
  max: number | null;
  maxLength: number | null;
}

export type ScoringMode = "none" | "manual" | "options" | "contributor" | "range";

export interface ScoreOption {
  id: Id;
  label: string;
  score: number;
  description: string;
}

export interface ScoreRange {
  id: Id;
  from: number;
  to: number;
  score: number;
  label: string;
}

export interface ScoringConfig {
  mode: ScoringMode;
  /** Bounds for manually entered scores. */
  min: number;
  max: number;
  options: ScoreOption[];
  mainScore: number;
  coScore: number;
  /** Number field whose value selects a range (range mode). */
  sourceFieldId: Id | null;
  ranges: ScoreRange[];
  /** Optional number field that multiplies the base score (e.g. per credit). */
  multiplierFieldId: Id | null;
  /** Maximum total this criterion (including its children) can contribute. */
  cap: number | null;
  conditions: string;
}

export type FileCategory = "pdf" | "image" | "word" | "excel" | "powerpoint" | "any";

export interface EvidenceRequirement {
  id: Id;
  label: string;
  description: string;
  required: boolean;
  multiple: boolean;
  accept: FileCategory[];
  maxSizeMb: number;
}

export interface NodeNotes {
  instructions: string;
  notes: string;
  conditions: string;
  validity: string;
  remarks: string;
  explanation: string;
}

export type NodeStatus = "active" | "archived";

export interface AssessmentNode {
  id: Id;
  versionId: Id;
  parentId: Id | null;
  order: number;
  title: string;
  description: string;
  status: NodeStatus;
  /** Whether personnel can record workload entries directly on this criterion. */
  acceptsEntries: boolean;
  allowMultipleEntries: boolean;
  fields: AssessmentField[];
  scoring: ScoringConfig;
  evidence: EvidenceRequirement[];
  evidenceInstructions: string;
  notes: NodeNotes;
}

export type FieldValue = string | number | boolean | string[] | { from: string; to: string } | null;

export interface Attachment {
  id: Id;
  /** Evidence requirement id or file-type field id this file belongs to. */
  slotId: Id;
  name: string;
  size: number;
  mime: string;
  description: string;
  /** Inline preview for sample data; real uploads are read from the file store. */
  inlineUrl: string | null;
  uploadedAt: string;
}

export interface EntryScoreInput {
  optionId: Id | null;
  contributorRole: "main" | "co" | null;
  manual: number | null;
}

export type EntryDecision = "pending" | "approved" | "rejected" | "revision";

export interface EntryReview {
  decision: EntryDecision;
  /** Reviewer-approved score. Never replaces `proposedScore`. */
  approvedScore: number | null;
  comment: string;
  reviewerId: Id | null;
  decidedAt: string | null;
}

export interface WorkEntry {
  id: Id;
  submissionId: Id;
  nodeId: Id;
  values: Record<Id, FieldValue>;
  scoreInput: EntryScoreInput;
  /** Score proposed by personnel, computed when the entry was last saved. */
  proposedScore: number;
  note: string;
  attachments: Attachment[];
  review: EntryReview;
  createdAt: string;
  updatedAt: string;
}

export type SubmissionStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "revision_required"
  | "resubmitted"
  | "approved"
  | "rejected";

export interface Submission {
  id: Id;
  periodId: Id;
  versionId: Id;
  userId: Id;
  status: SubmissionStatus;
  submittedAt: string | null;
  updatedAt: string;
}

export type ReviewEventKind = "status" | "entry_decision" | "score_adjusted" | "comment";

export interface ReviewEvent {
  id: Id;
  submissionId: Id;
  entryId: Id | null;
  actorId: Id;
  kind: ReviewEventKind;
  fromStatus: SubmissionStatus | null;
  toStatus: SubmissionStatus | null;
  decision: EntryDecision | null;
  previousScore: number | null;
  newScore: number | null;
  comment: string;
  at: string;
}

export type AuditArea = "criteria" | "period" | "submission" | "review";

export interface AuditEvent {
  id: Id;
  actorId: Id;
  area: AuditArea;
  message: string;
  at: string;
}
