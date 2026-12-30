import { describe, expect, it } from "vitest";
import { buildSeed } from "@/services/mock/seed";
import { validateMockDb } from "@/services/mock/migrations";

describe("mock seed scenarios", () => {
  it("provides deterministic cross-faculty roles, rosters, periods, and submission states", () => {
    const now = Date.parse("2027-01-02T03:04:05.000Z");
    const seed = buildSeed(now);
    validateMockDb(seed);

    expect(seed.users.find((user) => user.id === "u_admin")?.role).toBe("admin");
    expect(seed.users.find((user) => user.id === "u_p7")?.role).toBe("personnel");
    expect(seed.hrAssignments).toEqual([
      expect.objectContaining({
        userId: "u_p2",
        facultyId: "fac_sci",
        assignedBy: "u_admin",
        status: "active",
      }),
    ]);

    expect(
      seed.employeeProfiles
        .filter((profile) => ["u_p7", "u_p8", "u_p9"].includes(profile.userId))
        .map((profile) => [profile.facultyId, profile.branchId, profile.personnelCategory]),
    ).toEqual([
      ["fac_eng", "br_ce", "academic"],
      ["fac_eng", "br_ce", "academic"],
      ["fac_eng", "br_ce", "support"],
    ]);
    expect(seed.periods.map((period) => period.status)).toEqual([
      "closed",
      "open",
      "upcoming",
      "closed",
    ]);
    expect(seed.periods.find((period) => period.id === "per_2569_2")).toMatchObject({
      publishedAt: null,
      publishedBy: null,
    });
    expect(seed.periods.find((period) => period.id === "per_2570_sample")).toMatchObject({
      status: "closed",
      eligiblePersonnelCategories: ["academic", "support"],
      publishedAt: "2027-01-01T03:04:05.000Z",
      publishedBy: "u_admin",
    });
    expect(seed.periodRosters.find((roster) => roster.id === "ros_seed_sample")).toMatchObject({
      periodId: "per_2570_sample",
      status: "confirmed",
      confirmedBy: "u_admin",
      entries: expect.arrayContaining([
        expect.objectContaining({ userId: "u_p7", personnelCategory: "academic" }),
        expect.objectContaining({ userId: "u_p9", personnelCategory: "support" }),
      ]),
    });
    expect(seed.submissions.map((submission) => submission.status)).toEqual(
      expect.arrayContaining([
        "draft",
        "submitted",
        "under_review",
        "revision_required",
        "resubmitted",
        "approved",
        "rejected",
      ]),
    );
    expect(buildSeed(now)).toEqual(seed);
  });
});
