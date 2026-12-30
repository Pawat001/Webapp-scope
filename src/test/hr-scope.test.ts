import { beforeEach, describe, expect, it } from "vitest";
import type { AssessmentService } from "@/services";
import { createMockService } from "@/services/mock/mock-service";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

describe("HR role assignment and faculty scope", () => {
  let actorId: string;
  let service: AssessmentService;

  beforeEach(() => {
    actorId = "u_admin";
    service = createMockService({
      kv: memoryKeyValueStore(),
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
  });

  it("lets Admin assign and revoke HR scope and prevents duplicate active assignments", async () => {
    const initial = await service.listHrAssignments();
    expect(initial).toHaveLength(1);
    expect(initial[0]).toMatchObject({ userId: "u_p2", facultyId: "fac_sci", status: "active" });

    await expect(
      service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_sci" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const second = await service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_eng" });
    expect(second).toMatchObject({ userId: "u_p2", facultyId: "fac_eng", status: "active" });

    const revoked = await service.revokeHrFaculty(second.id);
    expect(revoked).toMatchObject({
      id: second.id,
      status: "revoked",
      revokedBy: "u_admin",
    });
    expect(revoked.revokedAt).not.toBeNull();

    // Re-assigning after revocation creates a new active assignment while preserving history.
    const reassigned = await service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_eng" });
    expect(reassigned.id).not.toBe(second.id);
    expect(reassigned.status).toBe("active");
    expect((await service.listHrAssignments()).length).toBe(3);
  });

  it("denies Personnel (including Personnel + HR) from managing HR assignments", async () => {
    for (const userId of ["u_p1", "u_p2"]) {
      actorId = userId;
      await expect(service.listFaculties()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.listHrAssignments()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        service.assignHrFaculty({ userId: "u_p1", facultyId: "fac_sci" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(service.revokeHrFaculty("hr_seed_1")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  });

  it("enforces faculty-level HR scope and filters academic personnel only", async () => {
    actorId = "u_p2";
    const scope = await service.getMyHrScope();
    expect(scope.hasHrAccess).toBe(true);
    expect(scope.faculties.map((f) => f.id)).toEqual(["fac_sci"]);

    const academicSci = await service.listHrFacultyAcademicPersonnel("fac_sci");
    expect(academicSci.length).toBe(5);
    expect(academicSci.every((item) => item.personnelCategory === "academic")).toBe(true);
    // u_p6 is in fac_sci with personnelCategory: "support", so HR must not see them.
    expect(academicSci.some((item) => item.userId === "u_p6")).toBe(false);

    await expect(service.listHrFacultyAcademicPersonnel("fac_eng")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Regular personnel without HR assignment is denied even for their own faculty.
    actorId = "u_p1";
    expect((await service.getMyHrScope()).hasHrAccess).toBe(false);
    await expect(service.listHrFacultyAcademicPersonnel("fac_sci")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("supports multiple faculty assignments and immediate denial upon revocation", async () => {
    const engAssignment = await service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_eng" });

    actorId = "u_p2";
    const multiScope = await service.getMyHrScope();
    expect(multiScope.faculties.map((f) => f.id)).toEqual(["fac_sci", "fac_eng"]);
    const engineeringPersonnel = await service.listHrFacultyAcademicPersonnel("fac_eng");
    expect(engineeringPersonnel.map((person) => person.userId)).toEqual(["u_p7", "u_p8"]);

    actorId = "u_admin";
    await service.revokeHrFaculty(engAssignment.id);

    actorId = "u_p2";
    const updatedScope = await service.getMyHrScope();
    expect(updatedScope.faculties.map((f) => f.id)).toEqual(["fac_sci"]);
    await expect(service.listHrFacultyAcademicPersonnel("fac_eng")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("lets Personnel + HR retain their own Personnel capabilities without Admin/score access", async () => {
    actorId = "u_p2";
    const profile = await service.getMyEmployeeProfile();
    expect(profile.userId).toBe("u_p2");
    const mySubs = await service.listMySubmissions("u_p2");
    expect(mySubs.some((sub) => sub.id === "sub_p2")).toBe(true);
    await expect(service.listMySubmissions("u_p1")).rejects.toMatchObject({ code: "FORBIDDEN" });

    // HR must not access Admin review, scores, or publication methods.
    await expect(service.getAdminAssessmentView("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getSubmissionOwnerProfile("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.publishPeriod("per_2570_1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.applyReviewAction("sub_p2", "start", "test")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
