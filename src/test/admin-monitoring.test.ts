import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import type { MockDb } from "@/services/mock/migrations";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

describe("Admin university-wide monitoring dashboard service", () => {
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

  it("denies non-Admin users (including Personnel + HR) on direct service calls", async () => {
    for (const userId of ["u_p1", "u_p2", "u_p6"]) {
      actorId = userId;
      await expect(service.getAdminMonitoringDashboard("per_2570_1")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        service.getAdminMonitoringDashboard("per_2570_1", "fac_sci"),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  });

  it("returns zero counts, empty summaries, and empty rows for missing and draft rosters", async () => {
    const missing = await service.getAdminMonitoringDashboard("per_2570_1");
    expect(missing.rosterAvailability).toBe("missing");
    expect(missing.counts.eligibleCount).toBe(0);
    expect(missing.facultySummaries).toEqual([]);
    expect(missing.rows).toEqual([]);

    await service.generatePeriodRoster("per_2570_2");
    const draft = await service.getAdminMonitoringDashboard("per_2570_2");
    expect(draft.rosterAvailability).toBe("draft");
    expect(draft.counts.eligibleCount).toBe(0);
    expect(draft.facultySummaries).toEqual([]);
    expect(draft.rows).toEqual([]);
  });

  it("aggregates university-wide and individual faculty counts consistently with HR dashboard without double-counting or scores", async () => {
    // Move u_p4 into fac_eng before generating roster so both faculties have academic personnel
    const seeded = JSON.parse(
      JSON.stringify((await import("@/services/mock/seed")).buildSeed()),
    ) as MockDb;
    const p4 = seeded.employeeProfiles.find((p) => p.userId === "u_p4");
    if (!p4) throw new Error("p4 missing");
    p4.facultyId = "fac_eng";
    p4.facultyName = "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)";
    p4.branchId = "br_ce";
    p4.branchName = "สาขาวิชาวิศวกรรมคอมพิวเตอร์ (ข้อมูลจำลอง)";
    kv.set(MOCK_DB_KEY, JSON.stringify(seeded));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });

    await service.generatePeriodRoster("per_2570_2");
    await service.adjustPeriodRosterEntry("per_2570_2", {
      userId: "u_p5",
      included: false,
      reason: "ลาพักการศึกษา",
    });
    await service.confirmPeriodRoster("per_2570_2");
    await service.setPeriodStatus("per_2570_2", "open");

    // u_p2 (fac_sci): submitted
    actorId = "u_p2";
    const sub2 = await service.getOrCreateSubmission("u_p2", "per_2570_2");
    const ent2 = await service.createEntry(sub2.id, "n_portfolio");
    await service.updateEntry(ent2.id, { values: { f_port_summary: "ผลงาน 2" } });
    await service.submitSubmission(sub2.id);

    // u_p4 (fac_eng): approved
    actorId = "u_p4";
    const sub4 = await service.getOrCreateSubmission("u_p4", "per_2570_2");
    const ent4 = await service.createEntry(sub4.id, "n_portfolio");
    await service.updateEntry(ent4.id, { values: { f_port_summary: "ผลงาน 4" } });
    await service.submitSubmission(sub4.id);

    actorId = "u_admin";
    await service.applyReviewAction(sub4.id, "start", "");
    await service.reviewEntry(ent4.id, {
      decision: "approved",
      approvedScore: null,
      comment: "เรียบร้อย",
    });
    await service.applyReviewAction(sub4.id, "approve", "อนุมัติแล้ว");

    const allView = await service.getAdminMonitoringDashboard("per_2570_2");
    expect(allView.rosterAvailability).toBe("confirmed");
    expect(allView.scopeFacultyId).toBeNull();
    // Total included academic: u_p1, u_p2, u_p3 (fac_sci) + u_p4 (fac_eng) = 4 (u_p5 excluded, u_p6 support excluded)
    expect(allView.counts).toEqual({
      eligibleCount: 4,
      notYetSubmittedCount: 2,
      submittedOrUnderReviewCount: 1,
      revisionOrResubmittedCount: 0,
      approvedOrRejectedCount: 1,
      submittedRatePercent: 50,
    });

    const sciSummary = allView.facultySummaries.find((s) => s.facultyId === "fac_sci");
    const engSummary = allView.facultySummaries.find((s) => s.facultyId === "fac_eng");
    expect(sciSummary?.counts.eligibleCount).toBe(3);
    expect(engSummary?.counts.eligibleCount).toBe(1);
    expect((sciSummary?.counts.eligibleCount ?? 0) + (engSummary?.counts.eligibleCount ?? 0)).toBe(
      allView.counts.eligibleCount,
    );

    // Individual faculty Admin view matches HR dashboard view for fac_sci
    const adminSci = await service.getAdminMonitoringDashboard("per_2570_2", "fac_sci");
    actorId = "u_p2";
    const hrSci = await service.getHrFacultyDashboard("fac_sci", "per_2570_2");
    expect(adminSci.counts).toEqual(hrSci.counts);
    expect(adminSci.rows).toEqual(hrSci.rows);

    // Verify no scores or review comments leak into Admin monitoring response
    const serialized = JSON.stringify(allView);
    expect(serialized).not.toMatch(
      /proposedScore|approvedScore|assessments|evidenceAssessments|reviewerId|comment|เรียบร้อย|อนุมัติแล้ว/,
    );
  });

  it("supports academic, support, and all category filters on academic+support periods", async () => {
    const mixedPeriod = await service.createPeriod({
      name: "รอบรวมสายวิชาการและสนับสนุน",
      startDate: "2027-10-01",
      endDate: "2028-03-31",
      versionId: "ver_2570",
      eligiblePersonnelCategories: ["academic", "support"],
    });
    await service.generatePeriodRoster(mixedPeriod.id);
    await service.confirmPeriodRoster(mixedPeriod.id);

    const academic = await service.getAdminMonitoringDashboard(mixedPeriod.id, null, "academic");
    expect(academic.counts.eligibleCount).toBe(5);
    const support = await service.getAdminMonitoringDashboard(mixedPeriod.id, null, "support");
    expect(support.counts.eligibleCount).toBe(1);
    expect(support.rows[0]?.userId).toBe("u_p6");
    const all = await service.getAdminMonitoringDashboard(mixedPeriod.id, null, "all");
    expect(all.counts.eligibleCount).toBe(6);
  });
});
