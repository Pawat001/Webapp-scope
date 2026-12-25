import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { buildSeed } from "@/services/mock/seed";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

const periodId = "per_2570_1";
let actorId = "u_admin";
let service: AssessmentService;

function startScenario(keptSubmissionId: string) {
  const kv = memoryKeyValueStore();
  const db = buildSeed(Date.parse("2027-01-02T03:04:05.000Z"));
  for (const submission of db.submissions) {
    if (submission.periodId === periodId && submission.id !== keptSubmissionId) {
      submission.status = "rejected";
    }
  }
  kv.set(MOCK_DB_KEY, JSON.stringify(db));
  actorId = "u_admin";
  service = createMockService({
    kv,
    files: memoryFileStore(),
    getActorId: () => actorId,
    now: () => Date.parse("2027-01-02T03:04:05.000Z"),
  });
}

beforeEach(() => startScenario("sub_p1"));

describe("Phase 2.4 cross-role integration", () => {
  it("completes Personnel submission, Admin approval and publication, then revokes and restores results across unpublication", async () => {
    actorId = "u_p1";
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const incomplete = workload.entries.find((entry) => entry.nodeId === "n_teach_self");
    if (!incomplete) throw new Error("seed is missing the incomplete Personnel entry");
    await service.updateEntry(incomplete.id, {
      values: {
        ...incomplete.values,
        f_train_dates: { from: "2026-11-01", to: "2026-11-02" },
      },
    });
    await service.addAttachment(
      incomplete.id,
      "ev_train_cert",
      new File(["certificate"], "certificate.pdf", { type: "application/pdf" }),
    );
    expect((await service.submitSubmission("sub_p1")).status).toBe("submitted");

    actorId = "u_admin";
    await service.setPeriodStatus(periodId, "closed");
    const adminView = await service.getSubmissionBundle("sub_p1");
    for (const entry of adminView.entries) {
      await service.reviewEntry(entry.id, {
        decision: "approved",
        approvedScore: entry.proposedScore,
        comment: "ตรวจสอบแล้ว",
      });
    }
    expect((await service.applyReviewAction("sub_p1", "approve", "อนุมัติผล")).status).toBe(
      "approved",
    );
    const published = await service.publishPeriod(periodId);
    expect(published.status).toBe("closed");
    expect(published.publishedAt).not.toBeNull();

    actorId = "u_p1";
    const result = await service.getMyPublishedResult(periodId);
    expect(result).toMatchObject({ submissionId: "sub_p1" });
    expect(result?.items.length).toBeGreaterThan(0);
    expect(result?.totalScore).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toMatch(/proposed|reviewer|comment|evidence|audit|userId/);
    expect(await service.getMyPublishedResult(periodId)).toEqual(result);

    actorId = "u_p2";
    expect(await service.getMyPublishedResult(periodId)).toBeNull();
    actorId = "u_p6";
    await expect(service.getOrCreateSubmission("u_p6", periodId)).rejects.toMatchObject({
      code: "CONFLICT",
    });

    actorId = "u_admin";
    const beforeUnpublish = await service.getAdminAssessmentView("sub_p1");
    await service.unpublishPeriod(periodId, "แก้ไขผลก่อนเผยแพร่ใหม่");
    const afterUnpublish = await service.getAdminAssessmentView("sub_p1");
    expect(afterUnpublish.assessments).toEqual(beforeUnpublish.assessments);
    expect(afterUnpublish.history).toEqual(beforeUnpublish.history);
    expect(afterUnpublish.submission.status).toBe("approved");
    expect(afterUnpublish.period.status).toBe("closed");

    actorId = "u_p1";
    await expect(service.getMyPublishedResult(periodId)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    actorId = "u_admin";
    const audit = await service.listAudit(20);
    expect(audit[0]).toMatchObject({
      action: "period.unpublish_results",
      targetId: periodId,
      message: expect.stringContaining("แก้ไขผลก่อนเผยแพร่ใหม่"),
      actorId: "u_admin",
    });
    await service.publishPeriod(periodId);
    expect((await service.listPeriods()).find((period) => period.id === periodId)).toMatchObject({
      status: "closed",
      publishedBy: "u_admin",
    });
    actorId = "u_p1";
    expect((await service.getMyPublishedResult(periodId))?.items).toEqual(result?.items);
  });

  it("keeps evidence rejection independent until Admin separately returns the entry", async () => {
    startScenario("sub_p2");
    const before = await service.getSubmissionBundle("sub_p2");
    const beforeAdminView = await service.getAdminAssessmentView("sub_p2");
    const entry = before.entries.find((item) => item.attachments.length > 0);
    const attachment = entry?.attachments[0];
    if (!entry || !attachment) throw new Error("seed is missing an evidence attachment");
    const originalSubmissionStatus = before.submission.status;
    const originalEntryDecision = entry.review.decision;
    const originalAssessments = beforeAdminView.assessments;

    await service.reviewEvidence({
      submissionId: "sub_p2",
      entryId: entry.id,
      attachmentId: attachment.id,
      status: "revision",
      reason: "หลักฐานอ่านรายละเอียดไม่ชัด",
    });
    const afterEvidence = await service.getSubmissionBundle("sub_p2");
    const afterEvidenceAdminView = await service.getAdminAssessmentView("sub_p2");
    expect(afterEvidence.submission.status).toBe(originalSubmissionStatus);
    expect(afterEvidence.entries.find((item) => item.id === entry.id)?.review.decision).toBe(
      originalEntryDecision,
    );
    expect(afterEvidenceAdminView.assessments).toEqual(originalAssessments);
    expect(afterEvidence.evidenceAssessments).toContainEqual(
      expect.objectContaining({
        workloadEntryId: entry.id,
        attachmentId: attachment.id,
        status: "revision",
        reason: "หลักฐานอ่านรายละเอียดไม่ชัด",
        reviewerId: "u_admin",
      }),
    );

    const returned = await service.reviewEntry(entry.id, {
      decision: "revision",
      approvedScore: null,
      comment: "กรุณาส่งหลักฐานที่อ่านได้ชัดเจน",
    });
    expect(returned.review.decision).toBe("revision");
    expect((await service.getSubmissionBundle("sub_p2")).submission.status).toBe("under_review");
  });
});
