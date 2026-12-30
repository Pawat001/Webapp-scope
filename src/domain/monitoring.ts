/**
 * Pure monitoring aggregation helpers shared by the HR faculty dashboard
 * and the Admin university-wide monitoring dashboard.
 *
 * Uses confirmed PeriodRoster entries as the only eligible population and
 * never reads scores, scoring configuration, review comments, or evidence data.
 */
import type {
  EvaluationPeriod,
  Faculty,
  Id,
  PeriodRoster,
  PersonnelCategory,
  Submission,
  SubmissionStatus,
} from "./types";

export type MonitoringRosterAvailability = "confirmed" | "draft" | "missing";

export type MonitoringProgressStatus = "not_submitted" | SubmissionStatus;

export type MonitoringCategoryFilter = PersonnelCategory | "all";

export interface MonitoringCounts {
  eligibleCount: number;
  notYetSubmittedCount: number;
  submittedOrUnderReviewCount: number;
  revisionOrResubmittedCount: number;
  approvedOrRejectedCount: number;
  submittedRatePercent: number;
}

export interface MonitoringPersonnelRow {
  userId: Id;
  employeeId: string;
  fullName: string;
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
  progressStatus: MonitoringProgressStatus;
  submittedAt: string | null;
  updatedAt: string | null;
}

export interface FacultyMonitoringSummary {
  facultyId: Id | null;
  facultyCode: string | null;
  facultyName: string;
  counts: MonitoringCounts;
}

export function emptyMonitoringCounts(): MonitoringCounts {
  return {
    eligibleCount: 0,
    notYetSubmittedCount: 0,
    submittedOrUnderReviewCount: 0,
    revisionOrResubmittedCount: 0,
    approvedOrRejectedCount: 0,
    submittedRatePercent: 0,
  };
}

export function computeMonitoringCounts(
  rows: ReadonlyArray<Pick<MonitoringPersonnelRow, "progressStatus">>,
): MonitoringCounts {
  let notYetSubmittedCount = 0;
  let submittedOrUnderReviewCount = 0;
  let revisionOrResubmittedCount = 0;
  let approvedOrRejectedCount = 0;

  for (const row of rows) {
    if (row.progressStatus === "not_submitted" || row.progressStatus === "draft") {
      notYetSubmittedCount += 1;
    } else if (row.progressStatus === "submitted" || row.progressStatus === "under_review") {
      submittedOrUnderReviewCount += 1;
    } else if (row.progressStatus === "revision_required" || row.progressStatus === "resubmitted") {
      revisionOrResubmittedCount += 1;
    } else {
      approvedOrRejectedCount += 1;
    }
  }

  const eligibleCount = rows.length;
  const submittedCount = eligibleCount - notYetSubmittedCount;
  const submittedRatePercent =
    eligibleCount === 0 ? 0 : Math.round((submittedCount / eligibleCount) * 100);

  return {
    eligibleCount,
    notYetSubmittedCount,
    submittedOrUnderReviewCount,
    revisionOrResubmittedCount,
    approvedOrRejectedCount,
    submittedRatePercent,
  };
}

export function buildMonitoringRows(params: {
  roster: PeriodRoster;
  period: Pick<EvaluationPeriod, "id" | "eligiblePersonnelCategories">;
  submissions: ReadonlyArray<
    Pick<Submission, "periodId" | "userId" | "status" | "submittedAt" | "updatedAt">
  >;
  facultyId: Id | null;
  categoryFilter: MonitoringCategoryFilter;
}): MonitoringPersonnelRow[] {
  const { roster, period, submissions, facultyId, categoryFilter } = params;
  if (roster.status !== "confirmed") return [];

  const submissionsByUser = new Map<
    Id,
    Pick<Submission, "periodId" | "userId" | "status" | "submittedAt" | "updatedAt">
  >();
  for (const submission of submissions) {
    if (submission.periodId === period.id) {
      submissionsByUser.set(submission.userId, submission);
    }
  }

  const seenUsers = new Set<Id>();
  const rows: MonitoringPersonnelRow[] = [];

  for (const entry of roster.entries) {
    if (!entry.included) continue;
    if (facultyId !== null && entry.facultyId !== facultyId) continue;
    if (!period.eligiblePersonnelCategories.includes(entry.personnelCategory)) continue;
    if (categoryFilter !== "all" && entry.personnelCategory !== categoryFilter) continue;
    if (seenUsers.has(entry.userId)) continue;
    seenUsers.add(entry.userId);

    const submission = submissionsByUser.get(entry.userId);
    const progressStatus: MonitoringProgressStatus = submission
      ? submission.status
      : "not_submitted";

    rows.push({
      userId: entry.userId,
      employeeId: entry.employeeId,
      fullName: entry.fullName,
      facultyId: entry.facultyId,
      facultyName: entry.facultyName,
      branchId: entry.branchId,
      branchName: entry.branchName,
      personnelCategory: entry.personnelCategory,
      progressStatus,
      submittedAt: submission?.submittedAt ?? null,
      updatedAt: submission?.updatedAt ?? null,
    });
  }

  return rows;
}

export function buildFacultyMonitoringSummaries(params: {
  faculties: ReadonlyArray<Faculty>;
  rows: ReadonlyArray<MonitoringPersonnelRow>;
}): FacultyMonitoringSummary[] {
  const { faculties, rows } = params;
  const rowsByFaculty = new Map<Id | null, MonitoringPersonnelRow[]>();

  for (const row of rows) {
    const key = row.facultyId ?? null;
    const list = rowsByFaculty.get(key) ?? [];
    list.push(row);
    rowsByFaculty.set(key, list);
  }

  const summaries: FacultyMonitoringSummary[] = faculties.map((faculty) => ({
    facultyId: faculty.id,
    facultyCode: faculty.code,
    facultyName: faculty.name,
    counts: computeMonitoringCounts(rowsByFaculty.get(faculty.id) ?? []),
  }));

  // Include unassigned/legacy null-faculty rows if any exist in the confirmed roster.
  const unassignedRows = rowsByFaculty.get(null);
  if (unassignedRows && unassignedRows.length > 0) {
    summaries.push({
      facultyId: null,
      facultyCode: null,
      facultyName: "ไม่ระบุคณะ",
      counts: computeMonitoringCounts(unassignedRows),
    });
  }

  return summaries;
}
