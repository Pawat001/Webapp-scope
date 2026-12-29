import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import type { MockDb } from "@/services/mock/migrations";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { buildSeed } from "@/services/mock/seed";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

describe("Employee profile service", () => {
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

  it("lets Personnel read only their own profile", async () => {
    actorId = "u_p1";
    const profile = await service.getMyEmployeeProfile();
    expect(profile.userId).toBe("u_p1");
    expect(profile.employeeId).not.toBe(profile.userId);
    expect(await service.listUsers()).toHaveLength(1);
    expect(await service.listUsers()).toContainEqual(expect.objectContaining({ id: "u_p1" }));
    expect("getEmployeeProfile" in service).toBe(false);
  });

  it("denies Personnel access to the submission-owner profile method", async () => {
    actorId = "u_p1";
    await expect(service.getSubmissionOwnerProfile("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("lets Admin read only the owner profile through a real submission ID", async () => {
    const ownerProfile = await service.getSubmissionOwnerProfile("sub_p2");
    expect(ownerProfile.profile.userId).toBe("u_p2");
    expect(ownerProfile.assessmentProfileSnapshot).toBeNull();
    await expect(service.getSubmissionOwnerProfile("u_p2")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("captures a first-submission snapshot and does not fabricate one for an existing submission", async () => {
    const db = buildSeed();
    const newSubmission = db.submissions.find((submission) => submission.id === "sub_p4");
    if (!newSubmission) throw new Error("seed submission missing");
    newSubmission.status = "draft";
    newSubmission.submittedAt = null;
    newSubmission.assessmentProfileSnapshot = null;
    kv.set(MOCK_DB_KEY, JSON.stringify(db));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });

    actorId = "u_p4";
    const submitted = await service.submitSubmission("sub_p4");
    const profile = db.employeeProfiles.find((item) => item.userId === "u_p4");
    expect(profile).toBeDefined();
    expect(submitted.assessmentProfileSnapshot).toEqual({
      position: profile?.position,
      facultyOrUnit: profile?.facultyOrUnit,
      facultyId: profile?.facultyId ?? null,
      facultyName: profile?.facultyName ?? null,
      branchId: profile?.branchId ?? null,
      branchName: profile?.branchName ?? null,
      personnelCategory: profile?.personnelCategory ?? null,
    });

    const snapshot = submitted.assessmentProfileSnapshot;
    if (!snapshot) throw new Error("submission snapshot missing");
    const persistedDb = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    const submittedRecord = persistedDb.submissions.find(
      (submission) => submission.id === "sub_p4",
    );
    const changedProfile = persistedDb.employeeProfiles.find((item) => item.userId === "u_p4");
    if (!submittedRecord || !changedProfile) throw new Error("persisted profile data missing");
    submittedRecord.status = "revision_required";
    changedProfile.position = "ตำแหน่งใหม่ (ข้อมูลจำลอง)";
    changedProfile.facultyOrUnit = "หน่วยงานใหม่ (ข้อมูลจำลอง)";
    changedProfile.facultyId = "fac_eng";
    changedProfile.facultyName = "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)";
    changedProfile.branchId = "br_ce";
    changedProfile.branchName = "สาขาวิชาวิศวกรรมคอมพิวเตอร์ (ข้อมูลจำลอง)";
    changedProfile.personnelCategory = "support";
    kv.set(MOCK_DB_KEY, JSON.stringify(persistedDb));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    const resubmitted = await service.submitSubmission("sub_p4");
    expect(resubmitted.status).toBe("resubmitted");
    expect(resubmitted.assessmentProfileSnapshot).toEqual(snapshot);

    const oldDb = buildSeed();
    kv = memoryKeyValueStore();
    kv.set(MOCK_DB_KEY, JSON.stringify(oldDb));
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    actorId = "u_p4";
    const oldSubmission = await service.submitSubmission("sub_p4");
    expect(oldSubmission.assessmentProfileSnapshot).toBeNull();
  });

  it("keeps support personnel profile access while enforcing academic-only period eligibility", async () => {
    actorId = "u_p6";
    const profile = await service.getMyEmployeeProfile();
    expect(profile.personnelCategory).toBe("support");
    expect(profile.facultyId).toBe("fac_sci");
    expect(profile.branchId).toBe("br_stat");

    await expect(service.getOrCreateSubmission("u_p6", "per_2570_1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
