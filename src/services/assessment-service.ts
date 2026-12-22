/**
 * Service contract between the UI and any data source.
 * The UI only depends on this interface. `mock/` implements it with local sample data;
 * a real backend implementation goes in `http/` once the API exists (see docs/API_PROPOSAL.md).
 */
import type { ReviewAction } from "@/domain/workflow";
import type {
  AssessmentNode,
  AssessmentVersion,
  Attachment,
  AuditEvent,
  EntryDecision,
  EntryScoreInput,
  EvaluationPeriod,
  FieldValue,
  Id,
  PeriodStatus,
  ReviewEvent,
  Submission,
  User,
  WorkEntry,
} from "@/domain/types";

export class ServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "FORBIDDEN"
      | "VERSION_LOCKED"
      | "CONFLICT"
      | "VALIDATION"
      | "NETWORK"
      | "UNKNOWN",
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export interface VersionSummary extends AssessmentVersion {
  nodeCount: number;
  submissionCount: number;
  periods: Pick<EvaluationPeriod, "id" | "name" | "status">[];
  /** Locked versions belong to a closed round and can no longer be changed. */
  locked: boolean;
}

export interface SubmissionSummary {
  submission: Submission;
  user: User;
  entryCount: number;
  proposedTotal: number;
  approvedTotal: number;
  pendingEntries: number;
}

export interface SubmissionBundle {
  submission: Submission;
  user: User;
  period: EvaluationPeriod;
  version: AssessmentVersion;
  nodes: AssessmentNode[];
  entries: WorkEntry[];
  history: ReviewEvent[];
}

export interface PeriodInput {
  name: string;
  startDate: string;
  endDate: string;
  versionId: Id;
}

export type NodePatch = Partial<Omit<AssessmentNode, "id" | "versionId" | "parentId" | "order" | "status">>;

export interface EntryPatch {
  values?: Record<Id, FieldValue>;
  scoreInput?: EntryScoreInput;
  note?: string;
}

export interface EntryReviewInput {
  decision: EntryDecision;
  approvedScore: number | null;
  comment: string;
}

export interface AssessmentService {
  // People
  listUsers(): Promise<User[]>;

  // Rounds
  listPeriods(): Promise<EvaluationPeriod[]>;
  createPeriod(input: PeriodInput): Promise<EvaluationPeriod>;
  updatePeriod(id: Id, input: PeriodInput): Promise<EvaluationPeriod>;
  setPeriodStatus(id: Id, status: PeriodStatus): Promise<EvaluationPeriod>;
  deletePeriod(id: Id): Promise<void>;

  // Criteria versions
  listVersions(): Promise<VersionSummary[]>;
  createVersion(input: { name: string; note: string; basedOnVersionId: Id | null }): Promise<AssessmentVersion>;
  updateVersion(id: Id, input: { name: string; note: string }): Promise<AssessmentVersion>;
  deleteVersion(id: Id): Promise<void>;

  // Criteria
  listNodes(versionId: Id): Promise<AssessmentNode[]>;
  /** Number of workload entries recorded against each criterion of the version. */
  getNodeUsage(versionId: Id): Promise<Record<Id, number>>;
  createNode(versionId: Id, input: { parentId: Id | null; title: string }): Promise<{ nodes: AssessmentNode[]; createdId: Id }>;
  updateNode(id: Id, patch: NodePatch): Promise<AssessmentNode>;
  moveNode(id: Id, parentId: Id | null, index: number): Promise<AssessmentNode[]>;
  duplicateNode(id: Id): Promise<{ nodes: AssessmentNode[]; createdId: Id }>;
  /** Deletes the criterion, or archives it when submissions already reference it. */
  removeNode(id: Id): Promise<{ nodes: AssessmentNode[]; outcome: "deleted" | "archived" }>;
  setNodeStatus(id: Id, status: AssessmentNode["status"]): Promise<AssessmentNode[]>;

  // Submissions
  listSubmissionSummaries(periodId: Id): Promise<SubmissionSummary[]>;
  getSubmissionBundle(id: Id): Promise<SubmissionBundle>;
  /** Returns the staff member's assessment for the round, creating a draft when none exists. */
  getOrCreateSubmission(userId: Id, periodId: Id): Promise<Submission>;
  listMySubmissions(userId: Id): Promise<Submission[]>;
  submitSubmission(id: Id): Promise<Submission>;

  // Workload entries
  createEntry(submissionId: Id, nodeId: Id): Promise<WorkEntry>;
  updateEntry(id: Id, patch: EntryPatch): Promise<WorkEntry>;
  deleteEntry(id: Id): Promise<void>;

  // Attachments
  addAttachment(entryId: Id, slotId: Id, file: File, onProgress?: (percent: number) => void): Promise<WorkEntry>;
  updateAttachment(entryId: Id, attachmentId: Id, description: string): Promise<WorkEntry>;
  removeAttachment(entryId: Id, attachmentId: Id): Promise<WorkEntry>;
  /** A URL the browser can open to preview the file, or null when it is unavailable. */
  getAttachmentUrl(attachment: Attachment): Promise<string | null>;

  // Review
  applyReviewAction(submissionId: Id, action: ReviewAction, comment: string): Promise<Submission>;
  reviewEntry(entryId: Id, input: EntryReviewInput): Promise<WorkEntry>;
  addReviewComment(submissionId: Id, comment: string): Promise<ReviewEvent>;

  // Activity
  listAudit(limit: number): Promise<AuditEvent[]>;
}
