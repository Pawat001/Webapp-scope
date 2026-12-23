import type { EntryDecision, PeriodStatus, Role, SubmissionStatus } from "./types";

export type Tone = "neutral" | "info" | "warning" | "success" | "danger" | "brand";

export const SUBMISSION_STATUS: Record<
  SubmissionStatus,
  { label: string; tone: Tone; hint: string }
> = {
  draft: { label: "ฉบับร่าง", tone: "neutral", hint: "ยังไม่ได้ส่ง ท่านสามารถแก้ไขต่อได้" },
  submitted: { label: "ส่งแล้ว", tone: "info", hint: "รอผู้ตรวจเริ่มตรวจสอบ" },
  under_review: { label: "กำลังตรวจสอบ", tone: "brand", hint: "ผู้ตรวจกำลังตรวจสอบแบบประเมินนี้" },
  revision_required: {
    label: "ต้องแก้ไข",
    tone: "warning",
    hint: "ผู้ตรวจขอให้แก้ไข กรุณาปรับรายการที่ระบุแล้วส่งอีกครั้ง",
  },
  resubmitted: { label: "ส่งแก้ไขแล้ว", tone: "info", hint: "ส่งฉบับแก้ไขกลับไปให้ผู้ตรวจแล้ว" },
  approved: { label: "อนุมัติแล้ว", tone: "success", hint: "แบบประเมินได้รับการอนุมัติแล้ว" },
  rejected: { label: "ไม่อนุมัติ", tone: "danger", hint: "แบบประเมินไม่ผ่านการพิจารณา" },
};

export const ENTRY_DECISION: Record<EntryDecision, { label: string; tone: Tone }> = {
  pending: { label: "ยังไม่ตรวจ", tone: "neutral" },
  approved: { label: "อนุมัติ", tone: "success" },
  rejected: { label: "ไม่อนุมัติ", tone: "danger" },
  revision: { label: "ให้แก้ไข", tone: "warning" },
};

export type ReviewAction = "start" | "request_revision" | "approve" | "reject";

const TRANSITIONS: Record<ReviewAction, { from: SubmissionStatus[]; to: SubmissionStatus }> = {
  start: { from: ["submitted", "resubmitted"], to: "under_review" },
  request_revision: { from: ["submitted", "resubmitted", "under_review"], to: "revision_required" },
  approve: { from: ["submitted", "resubmitted", "under_review"], to: "approved" },
  reject: { from: ["submitted", "resubmitted", "under_review"], to: "rejected" },
};

export function canPersonnelEdit(status: SubmissionStatus): boolean {
  return status === "draft" || status === "revision_required";
}

export function isPeriodOpenForPersonnelWrites(status: PeriodStatus): boolean {
  return status === "open";
}

export function canCreateEntryInSubmission(status: SubmissionStatus): boolean {
  return status === "draft";
}

export function canCorrectEntry(
  submissionStatus: SubmissionStatus,
  entryDecision: EntryDecision,
): boolean {
  if (submissionStatus === "draft") return true;
  if (submissionStatus === "revision_required") return entryDecision === "revision";
  return false;
}

export function statusAfterSubmit(status: SubmissionStatus): SubmissionStatus {
  if (status === "draft") return "submitted";
  if (status === "revision_required") return "resubmitted";
  throw new Error("แบบประเมินนี้ถูกส่งไปแล้ว");
}

export function allowedReviewActions(status: SubmissionStatus): ReviewAction[] {
  return (Object.keys(TRANSITIONS) as ReviewAction[]).filter((a) =>
    TRANSITIONS[a].from.includes(status),
  );
}

export function applyReviewAction(
  status: SubmissionStatus,
  action: ReviewAction,
): SubmissionStatus {
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(status)) {
    throw new Error(
      `ไม่สามารถดำเนินการนี้ได้ขณะที่แบบประเมินอยู่ในสถานะ "${SUBMISSION_STATUS[status].label}"`,
    );
  }
  return rule.to;
}

export function canReviewEntries(status: SubmissionStatus): boolean {
  return status === "submitted" || status === "resubmitted" || status === "under_review";
}

export function canReview(role: Role): boolean {
  return role === "admin";
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "ผู้ดูแลระบบ",
  personnel: "บุคลากรสายวิชาการ",
};
