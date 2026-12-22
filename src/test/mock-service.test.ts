import { beforeEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import { EntryDetails } from "@/features/workload/entry-details";
import {
  createMockService,
  MOCK_DB_KEY,
  type MockAssessmentService,
} from "@/services/mock/mock-service";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";
import { buildSeed } from "@/services/mock/seed";

let actorId = "u_admin";
let service: MockAssessmentService;
const as = (id: string) => (actorId = id);

beforeEach(() => {
  actorId = "u_admin";
  service = createMockService({
    kv: memoryKeyValueStore(),
    files: memoryFileStore(),
    getActorId: () => actorId,
  });
});

describe("audit access", () => {
  it("allows Admins to read audit events and denies Personnel without changing the events", async () => {
    as("u_admin");
    const before = await service.listAudit(1000);
    expect(before.length).toBeGreaterThan(0);

    as("u_p1");
    await expect(service.listAudit(1000)).rejects.toMatchObject({ code: "FORBIDDEN" });

    as("u_admin");
    expect(await service.listAudit(1000)).toEqual(before);
  });
});

describe("criteria protection and versions", () => {
  it("archives a criterion that has submissions instead of deleting it, and can restore it", async () => {
    const result = await service.removeNode("n_research_pub");
    expect(result.outcome).toBe("archived");
    expect(result.nodes.find((n) => n.id === "n_research_pub")?.status).toBe("archived");
    const restored = await service.setNodeStatus("n_research_pub", "active");
    expect(restored.find((n) => n.id === "n_research_pub")?.status).toBe("active");
  });
  it("deletes a criterion nobody has used", async () => {
    const { createdId } = await service.createNode("ver_2570", { parentId: null, title: "ใหม่" });
    const result = await service.removeNode(createdId);
    expect(result.outcome).toBe("deleted");
    expect(result.nodes.some((n) => n.id === createdId)).toBe(false);
  });
  it("blocks changes to a version used by a closed round", async () => {
    await expect(service.updateNode("v1_n_research_pub", { title: "x" })).rejects.toMatchObject({
      code: "VERSION_LOCKED",
    });
  });
  it("keeps past assessments unchanged when the current criteria change", async () => {
    as("u_p1");
    const before = await service.getPersonnelWorkloadView("sub_p1_old");
    as("u_admin");
    const version = await service.createVersion({
      name: "ฉบับใหม่",
      note: "",
      basedOnVersionId: "ver_2570",
    });
    const nodes = await service.listNodes(version.id);
    const copyOfPub = nodes.find((n) => n.title === "ผลงานตีพิมพ์เผยแพร่");
    expect(copyOfPub && copyOfPub.id !== "n_research_pub").toBe(true);
    await service.updateNode("n_research_pub", { title: "เปลี่ยนชื่อ" });
    as("u_p1");
    const after = await service.getPersonnelWorkloadView("sub_p1_old");
    expect(after.nodes).toEqual(before.nodes);
    expect(after.entries).toEqual(before.entries);
  });
  it("only administrators can change criteria", async () => {
    as("u_p1");
    await expect(
      service.createNode("ver_2570", { parentId: null, title: "x" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("staff submission and review", () => {
  it("renders the Personnel workload model without score or review details", async () => {
    as("u_p1");
    const view = await service.getPersonnelWorkloadView("sub_p1");
    const entry = view.entries.find((candidate) =>
      view.nodes
        .find((node) => node.id === candidate.nodeId)
        ?.fields.some((field) => field.visible),
    );
    if (!entry) throw new Error("seed has no entry with factual fields");
    const node = view.nodes.find((item) => item.id === entry.nodeId);
    if (!node) throw new Error("entry criterion missing");

    const { container } = render(
      createElement(EntryDetails, { node, entry, onPreview: () => undefined }),
    );
    expect(container.textContent).not.toBe("");
    expect(container.textContent).not.toMatch(/คะแนน|ผลการตรวจ|ผู้ตรวจอนุมัติ|การให้คะแนน/);
  });

  it("Personnel cannot access the combined bundle or modify score input directly", async () => {
    as("u_p1");
    await expect(service.getSubmissionBundle("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getSubmissionBundle("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const target = workload.entries[0];
    if (!target) throw new Error("seed changed");
    await expect(
      service.updateEntry(target.id, {
        scoreInput: { optionId: "so_course_team", contributorRole: null, manual: null },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("allows deleting a legacy workload entry while retaining its historical score snapshot", async () => {
    as("u_admin");
    const before = await service.getAdminAssessmentView("sub_p1");
    const target = before.entries[0];
    if (!target) throw new Error("seed changed");
    const snapshot = before.legacyHistory.find((item) => item.workloadEntryId === target.id);
    if (!snapshot) throw new Error("legacy snapshot missing");

    as("u_p1");
    await service.deleteEntry(target.id);

    as("u_admin");
    const after = await service.getAdminAssessmentView("sub_p1");
    expect(after.entries.some((entry) => entry.id === target.id)).toBe(false);
    expect(after.archivedEntries).toContainEqual(target);
    expect(after.legacyHistory).toContainEqual(snapshot);
  });
  it("retains historically assessed attachment bytes and serves them only to Admin", async () => {
    const kv = memoryKeyValueStore();
    const files = memoryFileStore();
    const seed = buildSeed(1);
    const target = seed.workloadEntries.find(
      (entry) => entry.submissionId === "sub_p1" && entry.attachments.length > 0,
    );
    const unrelated = seed.workloadEntries.find(
      (entry) =>
        entry.submissionId === "sub_p2" &&
        entry.attachments.some((attachment) => attachment.id !== target?.attachments[0]?.id),
    );
    if (!target?.attachments[0] || !unrelated?.attachments[0])
      throw new Error("seed attachments missing");
    const attachment = target.attachments[0];
    attachment.inlineUrl = null;
    const unrelatedAttachment = unrelated.attachments[0];
    const historicalBlob = new Blob(["historical evidence"]);
    const unrelatedBlob = new Blob(["unrelated evidence"]);
    await files.put(attachment.id, historicalBlob);
    await files.put(unrelatedAttachment.id, unrelatedBlob);
    seed.evidenceAssessments.push({
      id: "historical-evidence-assessment",
      submissionId: target.submissionId,
      workloadEntryId: target.id,
      attachmentId: attachment.id,
      cycle: 1,
      status: "verified",
      reason: "Evidence verified",
      reviewerId: "u_rev",
      assessedAt: "2025-01-01T00:00:00.000Z",
    });
    kv.set(MOCK_DB_KEY, JSON.stringify(seed));
    service = createMockService({ kv, files, getActorId: () => actorId });

    as("u_p1");
    await service.deleteEntry(target.id);
    await expect(service.getAttachmentUrl(attachment)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await files.get(attachment.id)).toBe(historicalBlob);
    expect(await files.get(unrelatedAttachment.id)).toBe(unrelatedBlob);

    as("u_admin");
    const view = await service.getAdminAssessmentView("sub_p1");
    expect(
      view.archivedEntries.find((entry) => entry.id === target.id)?.attachments,
    ).toContainEqual(attachment);
    expect(view.evidenceAssessments).toContainEqual(
      expect.objectContaining({ attachmentId: attachment.id, workloadEntryId: target.id }),
    );
    expect(await service.getAttachmentUrl(attachment)).toMatch(/^blob:/);

    const restoredService = createMockService({ kv, files, getActorId: () => actorId });
    const restoredView = await restoredService.getAdminAssessmentView("sub_p1");
    expect(restoredView.archivedEntries.some((entry) => entry.id === target.id)).toBe(true);
    expect(await restoredService.getAttachmentUrl(attachment)).toMatch(/^blob:/);
  });
  it("refuses to submit while entries are incomplete, then accepts once fixed", async () => {
    as("u_p1");
    await expect(service.submitSubmission("sub_p1")).rejects.toMatchObject({ code: "VALIDATION" });
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const incomplete = workload.entries.find((e) => e.nodeId === "n_teach_self");
    if (!incomplete) throw new Error("seed changed");
    const updated = await service.updateEntry(incomplete.id, {
      values: { ...incomplete.values, f_train_dates: { from: "2026-11-01", to: "2026-11-02" } },
    });
    expect(updated.values["f_train_dates"]).toEqual({ from: "2026-11-01", to: "2026-11-02" });
    expect(updated).not.toHaveProperty("proposedScore");
    expect(updated).not.toHaveProperty("scoreInput");
    await service.addAttachment(
      incomplete.id,
      "ev_train_cert",
      new File(["x"], "cert.pdf", { type: "application/pdf" }),
    );
    expect((await service.submitSubmission("sub_p1")).status).toBe("submitted");
    await expect(service.updateEntry(incomplete.id, { note: "late" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });
  it("rejects attachments that break the file rules", async () => {
    as("u_p1");
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const target = workload.entries.find((e) => e.nodeId === "n_teach_self");
    if (!target) throw new Error("seed changed");
    await expect(
      service.addAttachment(target.id, "ev_train_cert", new File(["x"], "cert.exe")),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
  it("keeps the proposed score when an Admin adjusts it, and records the history", async () => {
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p2");
    const target = bundle.entries.find((e) => e.nodeId === "n_service_speaker");
    if (!target) throw new Error("seed changed");
    const reviewed = await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1,
      comment: "ปรับตามชั่วโมง",
    });
    expect(reviewed.proposedScore).toBe(2);
    expect(reviewed.review.approvedScore).toBe(1);
    const after = await service.getSubmissionBundle("sub_p2");
    expect(after.submission.status).toBe("under_review");
    expect(
      after.history.some(
        (h) => h.kind === "score_adjusted" && h.previousScore === 2 && h.newScore === 1,
      ),
    ).toBe(true);
    await expect(service.applyReviewAction("sub_p2", "approve", "")).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });
  it("persists each successive Admin assessment as a separate history cycle", async () => {
    const kv = memoryKeyValueStore();
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p2");
    const target = bundle.entries.find((entry) => entry.nodeId === "n_service_speaker");
    if (!target) throw new Error("seed changed");

    await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1,
      comment: "first assessment",
    });
    await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1.5,
      comment: "reassessment",
    });

    const persisted = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as {
      assessments: Array<{ workloadEntryId: string; cycle: number; reason: string }>;
    };
    expect(
      persisted.assessments
        .filter((assessment) => assessment.workloadEntryId === target.id)
        .map(({ cycle, reason }) => ({ cycle, reason })),
    ).toEqual([
      { cycle: 1, reason: "first assessment" },
      { cycle: 2, reason: "reassessment" },
    ]);
  });
  it("sends a submission back for revision and takes it again after resubmission", async () => {
    as("u_p4");
    expect((await service.submitSubmission("sub_p4")).status).toBe("resubmitted");
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p4");
    expect(bundle.entries.every((e) => e.review.decision !== "revision")).toBe(true);
    for (const e of bundle.entries)
      await service.reviewEntry(e.id, { decision: "approved", approvedScore: null, comment: "" });
    expect((await service.applyReviewAction("sub_p4", "approve", "")).status).toBe("approved");
    const history = (await service.getSubmissionBundle("sub_p4")).history;
    expect(history.filter((h) => h.kind === "status").map((h) => h.toStatus)).toEqual(
      expect.arrayContaining(["revision_required", "resubmitted", "under_review", "approved"]),
    );
  });
  it("staff cannot review", async () => {
    as("u_p1");
    await expect(service.applyReviewAction("sub_p2", "start", "")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
