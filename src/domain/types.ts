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

export type PersonnelCategory = "academic" | "support";

export interface Faculty {
  id: Id;
  code: string;
  name: string;
}

export interface Branch {
  id: Id;
  facultyId: Id;
  code: string;
  name: string;
}

export type HrAssignmentStatus = "active" | "revoked";

export interface HrFacultyAssignment {
  id: Id;
  userId: Id;
  facultyId: Id;
  assignedBy: Id;
  assignedAt: string;
  status: HrAssignmentStatus;
  revokedBy: Id | null;
  revokedAt: string | null;
}

export interface EmployeeProfile {
  userId: Id;
  employeeId: string;
  fullName: string;
  position: string;
  facultyOrUnit: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
  employmentType: string;
  startDate: string;
  employmentStatus: string;
  email: string;
}

export interface AssessmentProfileSnapshot {
  position: string;
  facultyOrUnit: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory | null;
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
  eligiblePersonnelCategories: PersonnelCategory[];
  publishedAt: string | null;
  publishedBy: Id | null;
}

export type PeriodRosterStatus = "draft" | "confirmed";
export type RosterEntrySource = "auto" | "manual";

export interface PeriodRosterEntry {
  userId: Id;
  employeeId: string;
  fullName: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
  included: boolean;
  source: RosterEntrySource;
  adjustmentReason: string;
  adjustedBy: Id | null;
  adjustedAt: string | null;
}

export interface PeriodRoster {
  id: Id;
  periodId: Id;
  status: PeriodRosterStatus;
  generatedAt: string;
  generatedBy: Id;
  confirmedAt: string | null;
  confirmedBy: Id | null;
  entries: PeriodRosterEntry[];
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

export interface WorkloadEntry {
  id: Id;
  submissionId: Id;
  nodeId: Id;
  values: Record<Id, FieldValue>;
  participationFacts: Record<Id, FieldValue>;
  note: string;
  attachments: Attachment[];
  createdAt: string;
  updatedAt: string;
}

export const PARTICIPATION_ROLE_FACT_ID: Id = "participationRole";

export interface HistoricalAttachment {
  submissionId: Id;
  workloadEntryId: Id;
  attachment: Attachment;
}

export interface AssessmentRecord {
  id: Id;
  submissionId: Id;
  workloadEntryId: Id;
  cycle: number;
  score: number | null;
  status: EntryDecision;
  reviewerId: Id | null;
  assessedAt: string | null;
  reason: string;
  rubricVersionId: Id | null;
  supersedesAssessmentId: Id | null;
  origin: "legacy-v1" | "admin";
}

export type EvidenceAssessmentStatus = "pending" | "verified" | "rejected" | "revision";

export interface EvidenceAssessment {
  id: Id;
  submissionId: Id;
  attachmentId: Id;
  workloadEntryId: Id;
  cycle: number;
  status: EvidenceAssessmentStatus;
  reason: string;
  reviewerId: Id | null;
  assessedAt: string | null;
}

/** Immutable copy of V1 scoring and review fields; never used as an active score. */
export interface LegacyAssessmentSnapshot {
  id: Id;
  submissionId: Id;
  workloadEntryId: Id;
  nodeId: Id;
  sourceSchema: 1;
  scoreInput: EntryScoreInput;
  proposedScore: number;
  review: EntryReview;
}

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
  assessmentProfileSnapshot?: AssessmentProfileSnapshot | null;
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
  action?: string;
  targetType?: string;
  targetId?: Id;
  message: string;
  at: string;
}
