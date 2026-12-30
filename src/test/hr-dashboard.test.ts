import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import type { MockDb } from "@/services/mock/migrations";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

describe("HR Faculty Dashboard service", () => {
  let actorId: string;
  let service: AssessmentService;
  let kv: ReturnType<typeof memoryKeyValueStore>;

  beforeEach(() => {
    actorId = "u_admin";
    kv = memoryKeyValueStore();
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
  });

  it("handles missing and draft rosters with zero counts and empty rows", async () => {
    // Legacy period per_2570_1 has no PeriodRoster
    actorId = "u_p2";
    const missing = await service.getHrFacultyDashboard("fac_sci", "per_2570_1");
    expect(missing.rosterAvailability).toBe("missing");
    expect(missing.rosterConfirmedAt).toBeNull();
    expect(missing.counts).toEqual({
      eligibleCount: 0,
      notYetSubmittedCount: 0,
      submittedOrUnderReviewCount: 0,
      revisionOrResubmittedCount: 0,
      approvedOrRejectedCount: 0,
      submittedRatePercent: 0,
    });
    expect(missing.rows).toEqual([]);

    // Draft roster on per_2570_2 must not expose monitoring population
    actorId = "u_admin";
    await service.generatePeriodRoster("per_2570_2");

    actorId = "u_p2";
    const draft = await service.getHrFacultyDashboard("fac_sci", "per_2570_2");
    expect(draft.rosterAvailability).toBe("draft");
    expect(draft.rosterConfirmedAt).toBeNull();
    expect(draft.counts.eligibleCount).toBe(0);
    expect(draft.rows).toEqual([]);
  });

  it("aggregates confirmed roster across branches, ignores excluded entries, and omits scores/reviews", async () => {
    await service.generatePeriodRoster("per_2570_2");
    await service.adjustPeriodRosterEntry("per_2570_2", {
      userId: "u_p5",
      included: false,
      reason: "ลาพักการศึกษา",
    });
    await service.confirmPeriodRoster("per_2570_2");
    await service.setPeriodStatus("per_2570_2", "open");

    // u_p1: draft (counts as notYetSubmitted)
    actorId = "u_p1";
    await service.getOrCreateSubmission("u_p1", "per_2570_2");

    // u_p2: submitted
    actorId = "u_p2";
    const sub2 = await service.getOrCreateSubmission("u_p2", "per_2570_2");
    const ent2 = await service.createEntry(sub2.id, "n_portfolio");
    await service.updateEntry(ent2.id, { values: { f_port_summary: "ผลงาน 2" } });
    await service.submitSubmission(sub2.id);

    // u_p3: approved by admin
    actorId = "u_p3";
    const sub3 = await service.getOrCreateSubmission("u_p3", "per_2570_2");
    const ent3 = await service.createEntry(sub3.id, "n_portfolio");
    await service.updateEntry(ent3.id, { values: { f_port_summary: "ผลงาน 3" } });
    await service.submitSubmission(sub3.id);

    actorId = "u_admin";
    await service.applyReviewAction(sub3.id, "start", "");
    await service.reviewEntry(ent3.id, {
      decision: "approved",
      approvedScore: null,
      comment: "ดีมาก",
    });
    await service.applyReviewAction(sub3.id, "approve", "อนุมัติแล้ว");

    // u_p4: not_submitted (never created draft)

    actorId = "u_p2";
    const view = await service.getHrFacultyDashboard("fac_sci", "per_2570_2");
    expect(view.rosterAvailability).toBe("confirmed");
    expect(view.rosterConfirmedAt).not.toBeNull();
    // u_p1, u_p2, u_p3, u_p4 included; u_p5 excluded; u_p6 support excluded
    expect(view.counts).toEqual({
      eligibleCount: 4,
      notYetSubmittedCount: 2, // u_p1 (draft) + u_p4 (not_submitted)
      submittedOrUnderReviewCount: 1, // u_p2
      revisionOrResubmittedCount: 0,
      approvedOrRejectedCount: 1, // u_p3
      submittedRatePercent: 50,
    });
    expect(view.rows.map((r) => r.userId)).toEqual(["u_p1", "u_p2", "u_p3", "u_p4"]);
    expect(new Set(view.rows.map((r) => r.branchId))).toEqual(
      new Set(["br_cs", "br_math", "br_stat"]),
    );

    // Ensure no scores or review comments leak into the HR payload
    const serialized = JSON.stringify(view);
    expect(serialized).not.toMatch(
      /proposedScore|approvedScore|assessments|evidenceAssessments|reviewerId|comment|ดีมาก|อนุมัติแล้ว/,
    );
  });

  it("enforces faculty-scope on direct calls, supports multiple faculties, and denies after revocation", async () => {
    await service.generatePeriodRoster("per_2570_2");
    await service.confirmPeriodRoster("per_2570_2");

    // Direct call to unassigned faculty must be FORBIDDEN
    actorId = "u_p2";
    await expect(service.getHrFacultyDashboard("fac_eng", "per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Assign second faculty fac_eng to u_p2
    actorId = "u_admin";
    const engAssign = await service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_eng" });

    actorId = "u_p2";
    const engView = await service.getHrFacultyDashboard("fac_eng", "per_2570_2");
    expect(engView.faculty.id).toBe("fac_eng");
    expect(engView.counts.eligibleCount).toBe(2);
    expect(engView.rows.map((row) => row.userId)).toEqual(["u_p7", "u_p8"]);

    // Revoke fac_eng and verify immediate denial
    actorId = "u_admin";
    await service.revokeHrFaculty(engAssign.id);

    actorId = "u_p2";
    await expect(service.getHrFacultyDashboard("fac_eng", "per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("uses confirmed roster snapshot rather than current EmployeeProfile when employee transfers", async () => {
    await service.generatePeriodRoster("per_2570_2");
    await service.confirmPeriodRoster("per_2570_2");

    // Move u_p1 to fac_eng in current EmployeeProfile after roster confirmation
    const persisted = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    const p1 = persisted.employeeProfiles.find((p) => p.userId === "u_p1");
    if (!p1) throw new Error("p1 missing");
    p1.facultyId = "fac_eng";
    p1.facultyName = "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)";
    p1.branchId = "br_ce";
    p1.branchName = "สาขาวิชาวิศวกรรมคอมพิวเตอร์ (ข้อมูลจำลอง)";
    kv.set(MOCK_DB_KEY, JSON.stringify(persisted));

    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });

    actorId = "u_p2";
    const sciView = await service.getHrFacultyDashboard("fac_sci", "per_2570_2");
    expect(sciView.rows.some((r) => r.userId === "u_p1")).toBe(true);
  });

  it("supports academic, support, and all category filters on academic+support periods and preserves Personnel+HR separation", async () => {
    const mixedPeriod = await service.createPeriod({
      name: "รอบรวมสายวิชาการและสนับสนุน",
      startDate: "2027-10-01",
      endDate: "2028-03-31",
      versionId: "ver_2570",
      eligiblePersonnelCategories: ["academic", "support"],
    });
    await service.generatePeriodRoster(mixedPeriod.id);
    await service.confirmPeriodRoster(mixedPeriod.id);
    await service.setPeriodStatus(mixedPeriod.id, "open");

    actorId = "u_p2";
    const academicOnly = await service.getHrFacultyDashboard("fac_sci", mixedPeriod.id, "academic");
    expect(academicOnly.counts.eligibleCount).toBe(5);
    expect(academicOnly.rows.every((r) => r.personnelCategory === "academic")).toBe(true);

    const supportOnly = await service.getHrFacultyDashboard("fac_sci", mixedPeriod.id, "support");
    expect(supportOnly.counts.eligibleCount).toBe(1);
    expect(supportOnly.rows[0]?.userId).toBe("u_p6");

    const allCategories = await service.getHrFacultyDashboard("fac_sci", mixedPeriod.id, "all");
    expect(allCategories.counts.eligibleCount).toBe(6);

    // Personnel + HR retains Personnel self-assessment access without Admin rights
    const myProfile = await service.getMyEmployeeProfile();
    expect(myProfile.userId).toBe("u_p2");
    const mySub = await service.getOrCreateSubmission("u_p2", mixedPeriod.id);
    expect(mySub.userId).toBe("u_p2");
    await expect(service.getAdminAssessmentView("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.publishPeriod("per_2570_1")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
