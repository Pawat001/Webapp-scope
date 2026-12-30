/**
 * Service contract between the UI and any data source.
 * The UI only depends on this interface. `mock/` implements it with local sample data;
 * a real backend implementation goes in `http/` once the API exists (see docs/API_PROPOSAL.md).
 */
import type { ReviewAction } from "@/domain/workflow";
import type {
  KnowledgeArticle,
  KnowledgeArticleInput,
  KnowledgeAttachment,
  KnowledgeCategory,
  KnowledgeCategoryInput,
} from "@/domain/knowledge";
import type {
  AssessmentNode,
  AssessmentVersion,
  AssessmentRecord,
  AssessmentField,
  AssessmentProfileSnapshot,
  Attachment,
  AuditEvent,
  EmployeeProfile,
  EntryDecision,
  EntryScoreInput,
  EvidenceAssessment,
  EvidenceAssessmentStatus,
  EvaluationPeriod,
  Faculty,
  FieldType,
  FieldValue,
  HistoricalAttachment,
  HrFacultyAssignment,
  Id,
  LegacyAssessmentSnapshot,
  PeriodRoster,
  PeriodStatus,
  PersonnelCategory,
  ReviewEvent,
  Submission,
  SubmissionStatus,
  User,
  WorkloadEntry,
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
  evidenceAssessments: EvidenceAssessment[];
}

export interface SubmissionOwnerProfile {
  profile: EmployeeProfile;
  assessmentProfileSnapshot: AssessmentProfileSnapshot | null;
}

export interface HrScopeSummary {
  hasHrAccess: boolean;
  faculties: Faculty[];
  assignments: HrFacultyAssignment[];
}

export interface HrScopedPersonnelItem {
  userId: Id;
  employeeId: string;
  fullName: string;
  position: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
  employmentStatus: string;
}

export type HrRosterAvailability = "confirmed" | "draft" | "missing";

export type HrSubmissionProgressStatus = "not_submitted" | SubmissionStatus;

export type HrDashboardCategoryFilter = PersonnelCategory | "all";

export interface HrDashboardCounts {
  eligibleCount: number;
  notYetSubmittedCount: number;
  submittedOrUnderReviewCount: number;
  revisionOrResubmittedCount: number;
  approvedOrRejectedCount: number;
  submittedRatePercent: number;
}

export interface HrDashboardPersonnelRow {
  userId: Id;
  employeeId: string;
  fullName: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
  progressStatus: HrSubmissionProgressStatus;
  submittedAt: string | null;
  updatedAt: string | null;
}

export interface HrFacultyDashboardView {
  faculty: Faculty;
  period: Pick<
    EvaluationPeriod,
    "id" | "name" | "startDate" | "endDate" | "status" | "eligiblePersonnelCategories"
  >;
  rosterAvailability: HrRosterAvailability;
  rosterConfirmedAt: string | null;
  counts: HrDashboardCounts;
  rows: HrDashboardPersonnelRow[];
}

export interface AdminFacultyMonitoringSummary {
  facultyId: Id | null;
  facultyCode: string | null;
  facultyName: string;
  counts: HrDashboardCounts;
}

export interface AdminMonitoringDashboardView {
  scopeFacultyId: Id | null;
  faculty: Faculty | null;
  period: HrFacultyDashboardView["period"];
  rosterAvailability: HrRosterAvailability;
  rosterConfirmedAt: string | null;
  counts: HrDashboardCounts;
  facultySummaries: AdminFacultyMonitoringSummary[];
  rows: HrDashboardPersonnelRow[];
}

export type PersonnelFieldType = Exclude<FieldType, "score">;
export type PersonnelWorkloadField = Omit<AssessmentField, "type"> & {
  type: PersonnelFieldType;
};
export type PersonnelWorkloadCriterion = Omit<AssessmentNode, "fields" | "scoring" | "notes"> & {
  fields: PersonnelWorkloadField[];
  notes: Omit<AssessmentNode["notes"], "conditions" | "remarks">;
};

export interface RevisionRequest {
  entryId: Id;
  reason: string;
  requestedAt: string | null;
  cycle: number;
}

export interface PersonnelEvidenceAssessment {
  attachmentId: Id;
  status: EvidenceAssessmentStatus;
  /** Exposed only when the evidence did not pass. */
  reason: string;
}

/** Safe read model for Personnel screens; contains no scores or internal review data. */
export interface PersonnelWorkloadView {
  submission: Submission;
  period: EvaluationPeriod;
  version: AssessmentVersion;
  nodes: PersonnelWorkloadCriterion[];
  entries: WorkloadEntry[];
  revisionRequests: RevisionRequest[];
  evidenceAssessments: PersonnelEvidenceAssessment[];
}

/** Published scores for one Personnel member; contains no review or evidence metadata. */
export interface PersonnelPublishedResult {
  period: Pick<EvaluationPeriod, "id" | "name" | "publishedAt">;
  submissionId: Id;
  items: Array<{
    entryId: Id;
    nodeId: Id;
    criterionTitle: string;
    score: number;
    maxScore: number | null;
  }>;
  totalScore: number;
  totalMaxScore: number | null;
}

/** Full review read model for Admin-facing screens. */
export interface AdminAssessmentView {
  submission: Submission;
  user: User;
  period: EvaluationPeriod;
  version: AssessmentVersion;
  nodes: AssessmentNode[];
  entries: WorkloadEntry[];
  archivedEntries: WorkloadEntry[];
  historicalAttachments: HistoricalAttachment[];
  assessments: AssessmentRecord[];
  evidenceAssessments: EvidenceAssessment[];
  history: ReviewEvent[];
  legacyHistory: LegacyAssessmentSnapshot[];
}

export interface PeriodInput {
  name: string;
  startDate: string;
  endDate: string;
  versionId: Id;
  eligiblePersonnelCategories?: PersonnelCategory[];
}

export interface RosterEntryAdjustmentInput {
  userId: Id;
  included: boolean;
  reason: string;
}

export type NodePatch = Partial<
  Omit<AssessmentNode, "id" | "versionId" | "parentId" | "order" | "status">
>;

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

export interface EvidenceReviewInput {
  submissionId: Id;
  entryId: Id;
  attachmentId: Id;
  status: EvidenceAssessmentStatus;
  reason: string;
}

export interface AssessmentService {
  // Knowledge Center
  listCategories(): Promise<KnowledgeCategory[]>;
  createCategory(input: KnowledgeCategoryInput): Promise<KnowledgeCategory>;
  updateCategory(id: Id, input: KnowledgeCategoryInput): Promise<KnowledgeCategory>;
  deleteCategory(id: Id): Promise<void>;
  listArticles(): Promise<KnowledgeArticle[]>;
  getArticleById(id: Id): Promise<KnowledgeArticle>;
  createArticle(input: KnowledgeArticleInput): Promise<KnowledgeArticle>;
  updateArticle(id: Id, patch: Partial<KnowledgeArticleInput>): Promise<KnowledgeArticle>;
  publishArticle(id: Id): Promise<KnowledgeArticle>;
  unpublishArticle(id: Id): Promise<KnowledgeArticle>;
  archiveArticle(id: Id): Promise<KnowledgeArticle>;
  setFeatured(id: Id, isFeatured: boolean): Promise<KnowledgeArticle>;
  listKnowledgeAttachments(articleId: Id): Promise<KnowledgeAttachment[]>;
  addKnowledgeAttachment(articleId: Id, file: File): Promise<KnowledgeAttachment>;
  removeKnowledgeAttachment(articleId: Id, attachmentId: Id): Promise<void>;
  getKnowledgeAttachment(articleId: Id, attachmentId: Id): Promise<Blob | null>;
  setArticleCover(articleId: Id, file: File): Promise<KnowledgeArticle>;
  removeArticleCover(articleId: Id): Promise<KnowledgeArticle>;
  getArticleCover(articleId: Id): Promise<Blob | null>;

  // People
  listUsers(): Promise<User[]>;
  getMyEmployeeProfile(): Promise<EmployeeProfile>;
  getSubmissionOwnerProfile(submissionId: Id): Promise<SubmissionOwnerProfile>;

  // Organization & HR Scope
  listFaculties(): Promise<Faculty[]>;
  listHrAssignments(): Promise<HrFacultyAssignment[]>;
  assignHrFaculty(input: { userId: Id; facultyId: Id }): Promise<HrFacultyAssignment>;
  revokeHrFaculty(assignmentId: Id): Promise<HrFacultyAssignment>;
  getMyHrScope(): Promise<HrScopeSummary>;
  listHrFacultyAcademicPersonnel(facultyId: Id): Promise<HrScopedPersonnelItem[]>;
  getHrFacultyDashboard(
    facultyId: Id,
    periodId: Id,
    categoryFilter?: HrDashboardCategoryFilter,
  ): Promise<HrFacultyDashboardView>;
  getAdminMonitoringDashboard(
    periodId: Id,
    facultyId?: Id | null,
    categoryFilter?: HrDashboardCategoryFilter,
  ): Promise<AdminMonitoringDashboardView>;

  // Rounds
  listPeriods(): Promise<EvaluationPeriod[]>;
  createPeriod(input: PeriodInput): Promise<EvaluationPeriod>;
  updatePeriod(id: Id, input: PeriodInput): Promise<EvaluationPeriod>;
  setPeriodStatus(id: Id, status: PeriodStatus): Promise<EvaluationPeriod>;
  publishPeriod(id: Id): Promise<EvaluationPeriod>;
  unpublishPeriod(id: Id, reason: string): Promise<EvaluationPeriod>;
  deletePeriod(id: Id): Promise<void>;

  // Period Roster
  getPeriodRoster(periodId: Id): Promise<PeriodRoster | null>;
  generatePeriodRoster(periodId: Id): Promise<PeriodRoster>;
  refreshPeriodRoster(periodId: Id): Promise<PeriodRoster>;
  adjustPeriodRosterEntry(periodId: Id, input: RosterEntryAdjustmentInput): Promise<PeriodRoster>;
  confirmPeriodRoster(periodId: Id): Promise<PeriodRoster>;

  // Criteria versions
  listVersions(): Promise<VersionSummary[]>;
  createVersion(input: {
    name: string;
    note: string;
    basedOnVersionId: Id | null;
  }): Promise<AssessmentVersion>;
  updateVersion(id: Id, input: { name: string; note: string }): Promise<AssessmentVersion>;
  deleteVersion(id: Id): Promise<void>;

  // Criteria
  listNodes(versionId: Id): Promise<AssessmentNode[]>;
  /** Number of workload entries recorded against each criterion of the version. */
  getNodeUsage(versionId: Id): Promise<Record<Id, number>>;
  createNode(
    versionId: Id,
    input: { parentId: Id | null; title: string },
  ): Promise<{ nodes: AssessmentNode[]; createdId: Id }>;
  updateNode(id: Id, patch: NodePatch): Promise<AssessmentNode>;
  moveNode(id: Id, parentId: Id | null, index: number): Promise<AssessmentNode[]>;
  duplicateNode(id: Id): Promise<{ nodes: AssessmentNode[]; createdId: Id }>;
  /** Deletes the criterion, or archives it when submissions already reference it. */
  removeNode(id: Id): Promise<{ nodes: AssessmentNode[]; outcome: "deleted" | "archived" }>;
  setNodeStatus(id: Id, status: AssessmentNode["status"]): Promise<AssessmentNode[]>;

  // Submissions
  listSubmissionSummaries(periodId: Id): Promise<SubmissionSummary[]>;
  /** @deprecated Transitional Admin-only combined model; use the role-specific views for new code. */
  getSubmissionBundle(id: Id): Promise<SubmissionBundle>;
  getPersonnelWorkloadView(id: Id): Promise<PersonnelWorkloadView>;
  getMyPublishedResult(periodId: Id): Promise<PersonnelPublishedResult | null>;
  getAdminAssessmentView(id: Id): Promise<AdminAssessmentView>;
  /** Returns the staff member's assessment for the round, creating a draft when none exists. */
  getOrCreateSubmission(userId: Id, periodId: Id): Promise<Submission>;
  listMySubmissions(userId: Id): Promise<Submission[]>;
  submitSubmission(id: Id): Promise<Submission>;

  // Workload entries
  createEntry(submissionId: Id, nodeId: Id): Promise<WorkloadEntry>;
  updateEntry(id: Id, patch: EntryPatch): Promise<WorkloadEntry>;
  deleteEntry(id: Id): Promise<void>;

  // Attachments
  addAttachment(
    entryId: Id,
    slotId: Id,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<WorkloadEntry>;
  updateAttachment(entryId: Id, attachmentId: Id, description: string): Promise<WorkloadEntry>;
  removeAttachment(entryId: Id, attachmentId: Id): Promise<WorkloadEntry>;
  /** A URL the browser can open to preview the file, or null when it is unavailable. */
  getAttachmentUrl(attachment: Attachment): Promise<string | null>;

  // Review
  applyReviewAction(submissionId: Id, action: ReviewAction, comment: string): Promise<Submission>;
  reviewEntry(entryId: Id, input: EntryReviewInput): Promise<WorkEntry>;
  reviewEvidence(input: EvidenceReviewInput): Promise<EvidenceAssessment>;
  addReviewComment(submissionId: Id, comment: string): Promise<ReviewEvent>;

  // Activity
  listAudit(limit: number): Promise<AuditEvent[]>;
}
