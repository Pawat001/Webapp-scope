import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import type { MockDb } from "@/services/mock/migrations";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { buildSeed } from "@/services/mock/seed";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

describe("Period Roster and configurable eligibility", () => {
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

  it("generates a draft roster for active eligible academic personnel only and excludes unknown statuses", async () => {
    const db = buildSeed();
    const p5 = db.employeeProfiles.find((p) => p.userId === "u_p5");
    if (!p5) throw new Error("seed profile missing");
    p5.employmentStatus = "ลาศึกษาต่อ"; // unknown / non-active status
    kv.set(MOCK_DB_KEY, JSON.stringify(db));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });

    const roster = await service.generatePeriodRoster("per_2570_2");
    expect(roster.status).toBe("draft");
    const userIds = roster.entries.map((entry) => entry.userId);
    expect(userIds).toEqual(["u_p1", "u_p2", "u_p3", "u_p4", "u_p7", "u_p8"]);
    expect(userIds).not.toContain("u_p5"); // non-active status excluded
    expect(userIds).not.toContain("u_p6"); // support category excluded
  });

  it("preserves Admin adjustments on refresh, enforces reasons, and logs audit events", async () => {
    await service.generatePeriodRoster("per_2570_2");

    // Empty reason must fail
    await expect(
      service.adjustPeriodRosterEntry("per_2570_2", {
        userId: "u_p3",
        included: false,
        reason: "   ",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Manual inclusion of support personnel in academic-only period must fail
    await expect(
      service.adjustPeriodRosterEntry("per_2570_2", {
        userId: "u_p6",
        included: true,
        reason: "ทดลองเพิ่มสายสนับสนุน",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    const excluded = await service.adjustPeriodRosterEntry("per_2570_2", {
      userId: "u_p3",
      included: false,
      reason: "ลาคลอดตลอดรอบการประเมิน",
    });
    expect(excluded.entries.find((e) => e.userId === "u_p3")).toMatchObject({
      included: false,
      source: "manual",
      adjustmentReason: "ลาคลอดตลอดรอบการประเมิน",
      adjustedBy: "u_admin",
    });

    const refreshed = await service.refreshPeriodRoster("per_2570_2");
    expect(refreshed.entries.find((e) => e.userId === "u_p3")).toMatchObject({
      included: false,
      source: "manual",
      adjustmentReason: "ลาคลอดตลอดรอบการประเมิน",
    });

    const audit = await service.listAudit(10);
    expect(
      audit.some(
        (e) => e.action === "roster.exclude" && e.message.includes("ลาคลอดตลอดรอบการประเมิน"),
      ),
    ).toBe(true);
  });

  it("requires confirmed roster to open upcoming periods and freezes roster + org snapshot", async () => {
    await expect(service.setPeriodStatus("per_2570_2", "open")).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await service.generatePeriodRoster("per_2570_2");
    await expect(service.setPeriodStatus("per_2570_2", "open")).rejects.toMatchObject({
      code: "CONFLICT",
    });

    const confirmed = await service.confirmPeriodRoster("per_2570_2");
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.confirmedBy).toBe("u_admin");
    expect(confirmed.confirmedAt).not.toBeNull();

    // Immutable after confirmation
    await expect(service.refreshPeriodRoster("per_2570_2")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(
      service.adjustPeriodRosterEntry("per_2570_2", {
        userId: "u_p1",
        included: false,
        reason: "แก้ไขหลังยืนยัน",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      service.updatePeriod("per_2570_2", {
        name: "รอบที่ 2 ปีงบประมาณ 2570",
        startDate: "2027-04-01",
        endDate: "2027-09-30",
        versionId: "ver_2570",
        eligiblePersonnelCategories: ["academic", "support"],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const opened = await service.setPeriodStatus("per_2570_2", "open");
    expect(opened.status).toBe("open");

    // Transfer u_p1 to another faculty in persisted profile; confirmed roster snapshot must remain unchanged
    const persistedDb = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    const p1 = persistedDb.employeeProfiles.find((p) => p.userId === "u_p1");
    if (!p1) throw new Error("p1 missing");
    p1.facultyId = "fac_eng";
    p1.facultyName = "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)";
    p1.branchId = "br_ce";
    p1.branchName = "สาขาวิชาวิศวกรรมคอมพิวเตอร์ (ข้อมูลจำลอง)";
    kv.set(MOCK_DB_KEY, JSON.stringify(persistedDb));

    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    const afterTransfer = await service.getPeriodRoster("per_2570_2");
    expect(afterTransfer?.entries.find((e) => e.userId === "u_p1")).toMatchObject({
      facultyId: "fac_sci",
      branchId: "br_cs",
    });
  });

  it("enforces roster eligibility at both creation and submission time, and denies non-Admin roster writes", async () => {
    await service.generatePeriodRoster("per_2570_2");
    await service.adjustPeriodRosterEntry("per_2570_2", {
      userId: "u_p3",
      included: false,
      reason: "ย้ายสังกัดชั่วคราว",
    });
    await service.confirmPeriodRoster("per_2570_2");
    await service.setPeriodStatus("per_2570_2", "open");

    // Non-admin cannot manage rosters
    actorId = "u_p1";
    await expect(service.getPeriodRoster("per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.confirmPeriodRoster("per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Excluded academic user cannot create submission
    actorId = "u_p3";
    await expect(service.getOrCreateSubmission("u_p3", "per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Support user cannot create submission
    actorId = "u_p6";
    await expect(service.getOrCreateSubmission("u_p6", "per_2570_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Included academic user (and Personnel+HR u_p2) can create & submit
    actorId = "u_p2";
    const sub = await service.getOrCreateSubmission("u_p2", "per_2570_2");
    const entry = await service.createEntry(sub.id, "n_portfolio");
    await service.updateEntry(entry.id, { values: { f_port_summary: "ผลงานประจำรอบ" } });
    const submitted = await service.submitSubmission(sub.id);
    expect(submitted.status).toBe("submitted");

    // Even if a pre-existing draft somehow exists for an excluded user, submitSubmission independently blocks it
    const persistedDb = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    persistedDb.submissions.push({
      id: "sub_bypass_test",
      periodId: "per_2570_2",
      versionId: "ver_2570",
      userId: "u_p3",
      assessmentProfileSnapshot: null,
      status: "draft",
      submittedAt: null,
      updatedAt: "2027-04-02T00:00:00.000Z",
    });
    persistedDb.workloadEntries.push({
      id: "ent_bypass_test",
      submissionId: "sub_bypass_test",
      nodeId: "n_portfolio",
      values: { f_port_summary: "ทดสอบ" },
      participationFacts: {},
      note: "",
      attachments: [],
      createdAt: "2027-04-02T00:00:00.000Z",
      updatedAt: "2027-04-02T00:00:00.000Z",
    });
    kv.set(MOCK_DB_KEY, JSON.stringify(persistedDb));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    actorId = "u_p3";
    await expect(service.submitSubmission("sub_bypass_test")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("supports future extensibility with a period configured for both academic and support categories", async () => {
    const customPeriod = await service.createPeriod({
      name: "รอบพิเศษรวมสายสนับสนุน",
      startDate: "2027-10-01",
      endDate: "2028-03-31",
      versionId: "ver_2570",
      eligiblePersonnelCategories: ["academic", "support"],
    });
    expect(customPeriod.eligiblePersonnelCategories).toEqual(["academic", "support"]);

    const roster = await service.generatePeriodRoster(customPeriod.id);
    expect(
      roster.entries.some((e) => e.userId === "u_p6" && e.personnelCategory === "support"),
    ).toBe(true);
    await service.confirmPeriodRoster(customPeriod.id);
    await service.setPeriodStatus(customPeriod.id, "open");

    actorId = "u_p6";
    const sub = await service.getOrCreateSubmission("u_p6", customPeriod.id);
    const entry = await service.createEntry(sub.id, "n_portfolio");
    await service.updateEntry(entry.id, { values: { f_port_summary: "ผลงานสายสนับสนุน" } });
    const submitted = await service.submitSubmission(sub.id);
    expect(submitted.status).toBe("submitted");
  });
});
