import { beforeEach, describe, expect, it } from "vitest";
import type { MockDb, MockDbV1 } from "@/services/mock/migrations";
import { migrateMockDb, MockDbMigrationError } from "@/services/mock/migrations";
import { buildSeed } from "@/services/mock/seed";
import { createMockService, MOCK_DB_KEY } from "@/services/mock/mock-service";
import { memoryFileStore, memoryKeyValueStore } from "@/services/mock/stores";

const frozenV1Fixture: MockDbV1 = {
  schema: 1,
  users: [
    {
      id: "legacy-person",
      name: "Legacy Person",
      email: "legacy-person@example.test",
      role: "personnel",
      department: "Faculty",
      position: "Lecturer",
    },
    {
      id: "u_rev",
      name: "Legacy Reviewer",
      email: "reviewer@example.test",
      role: "reviewer",
      department: "Office",
      position: "Reviewer",
    },
  ],
  periods: [
    {
      id: "legacy-period",
      name: "Legacy Round",
      startDate: "2025-01-01",
      endDate: "2025-12-31",
      status: "closed",
      versionId: "legacy-version",
    },
  ],
  versions: [
    {
      id: "legacy-version",
      name: "Legacy Criteria",
      note: "",
      createdAt: "2025-01-01T00:00:00.000Z",
      basedOnVersionId: null,
    },
  ],
  nodes: [
    {
      id: "legacy-node",
      versionId: "legacy-version",
      parentId: null,
      order: 0,
      title: "Legacy Work",
      description: "",
      status: "active",
      acceptsEntries: true,
      allowMultipleEntries: true,
      fields: [],
      scoring: {
        mode: "contributor",
        min: 0,
        max: 0,
        options: [],
        mainScore: 2,
        coScore: 1,
        sourceFieldId: null,
        ranges: [],
        multiplierFieldId: null,
        cap: null,
        conditions: "",
      },
      evidence: [],
      evidenceInstructions: "",
      notes: {
        instructions: "",
        notes: "",
        conditions: "",
        validity: "",
        remarks: "",
        explanation: "",
      },
    },
  ],
  submissions: [
    {
      id: "legacy-submission",
      periodId: "legacy-period",
      versionId: "legacy-version",
      userId: "legacy-person",
      status: "approved",
      submittedAt: "2025-06-01T00:00:00.000Z",
      updatedAt: "2025-06-02T00:00:00.000Z",
    },
  ],
  entries: [
    {
      id: "legacy-entry",
      submissionId: "legacy-submission",
      nodeId: "legacy-node",
      values: {},
      scoreInput: { optionId: null, contributorRole: "co", manual: null },
      proposedScore: 7,
      note: "Original factual note",
      attachments: [
        {
          id: "legacy-attachment",
          slotId: "legacy-evidence",
          name: "legacy-proof.pdf",
          size: 12,
          mime: "application/pdf",
          description: "Original proof",
          inlineUrl: null,
          uploadedAt: "2025-05-01T00:00:00.000Z",
        },
      ],
      review: {
        decision: "approved",
        approvedScore: 1,
        comment: "Verified by legacy reviewer",
        reviewerId: "u_rev",
        decidedAt: "2025-06-02T00:00:00.000Z",
      },
      createdAt: "2025-05-01T00:00:00.000Z",
      updatedAt: "2025-06-02T00:00:00.000Z",
    },
  ],
  reviewEvents: [
    {
      id: "legacy-review-event",
      submissionId: "legacy-submission",
      entryId: "legacy-entry",
      actorId: "u_rev",
      kind: "entry_decision",
      fromStatus: null,
      toStatus: null,
      decision: "approved",
      previousScore: null,
      newScore: 1,
      comment: "Verified by legacy reviewer",
      at: "2025-06-02T00:00:00.000Z",
    },
  ],
  auditEvents: [
    {
      id: "legacy-audit-event",
      actorId: "u_rev",
      area: "review",
      message: "Legacy approval recorded",
      at: "2025-06-02T00:00:00.000Z",
    },
  ],
};

function legacyDb(db: MockDb): MockDbV1 {
  const states = new Map(db.legacyEntryStates.map((state) => [state.workloadEntryId, state]));
  return {
    schema: 1,
    users: db.users.map((user) => ({
      ...user,
      role: user.id === "u_rev" ? "reviewer" : user.role,
    })),
    periods: structuredClone(db.periods),
    versions: structuredClone(db.versions),
    nodes: structuredClone(db.nodes),
    submissions: structuredClone(db.submissions),
    entries: db.workloadEntries.map((entry) => {
      const state = states.get(entry.id);
      if (!state) throw new Error(`Missing legacy entry state for ${entry.id}`);
      return {
        id: entry.id,
        submissionId: entry.submissionId,
        nodeId: entry.nodeId,
        values: structuredClone(entry.values),
        scoreInput: structuredClone(state.scoreInput),
        proposedScore: state.proposedScore,
        note: entry.note,
        attachments: structuredClone(entry.attachments),
        review: structuredClone(state.review),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      };
    }),
    reviewEvents: structuredClone(db.reviewEvents),
    auditEvents: structuredClone(db.auditEvents),
  };
}

describe("mock database migrations", () => {
  let source: MockDb;
  let v1: MockDbV1;

  beforeEach(() => {
    source = buildSeed(1);
    v1 = legacyDb(source);
  });

  it("preserves workload, score snapshots, review actors, audit history, and attachment references", () => {
    const migrated = migrateMockDb(v1);
    const sourceEntry = source.workloadEntries.find((entry) => entry.attachments.length > 0);
    if (!sourceEntry) throw new Error("seed has no attachment");

    const legacyEntry = v1.entries.find((entry) => entry.id === sourceEntry.id);
    const workloadEntry = migrated.workloadEntries.find((entry) => entry.id === sourceEntry.id);
    const snapshot = migrated.legacyAssessmentSnapshots.find(
      (item) => item.workloadEntryId === sourceEntry.id,
    );
    expect(workloadEntry).toMatchObject({
      values: sourceEntry.values,
      note: sourceEntry.note,
      attachments: sourceEntry.attachments,
    });
    expect(snapshot).toMatchObject({
      scoreInput: legacyEntry?.scoreInput,
      proposedScore: legacyEntry?.proposedScore,
      review: legacyEntry?.review,
    });
    expect(migrated.reviewEvents).toEqual(v1.reviewEvents);
    expect(migrated.auditEvents).toEqual(v1.auditEvents);
    expect(migrated.users.find((user) => user.id === "u_rev")?.role).toBe("admin");
    expect(migrated.users.find((user) => user.id === "u_p1")?.role).toBe("personnel");
    expect(migrated.periods).toEqual(
      v1.periods.map((period) => ({ ...period, publishedAt: null, publishedBy: null })),
    );
  });

  it("is idempotent when an already-migrated database is loaded again", () => {
    const migrated = migrateMockDb(v1);
    expect(migrateMockDb(migrated)).toEqual(migrated);
  });

  it("migrates V1, V2, V3, and V4 data to V6 with unpublished periods and preserves records", () => {
    const v5FromV1 = migrateMockDb(v1);
    const v4 = structuredClone(v5FromV1) as unknown as Record<string, unknown>;
    v4["schema"] = 4;
    (v4["periods"] as Array<Record<string, unknown>>).forEach((period) => {
      delete period["publishedAt"];
      delete period["publishedBy"];
    });
    const v5FromV4 = migrateMockDb(v4);
    const v3 = structuredClone(v4);
    v3["schema"] = 3;
    (v3["knowledgeArticles"] as Array<Record<string, unknown>>).forEach(
      (article) => delete article["coverImage"],
    );
    const v5FromV3 = migrateMockDb(v3);
    const v2 = structuredClone(v3);
    v2["schema"] = 2;
    delete v2["knowledgeCategories"];
    delete v2["knowledgeArticles"];
    delete v2["knowledgeAttachments"];
    const v5FromV2 = migrateMockDb(v2);
    for (const migrated of [v5FromV1, v5FromV2, v5FromV3, v5FromV4]) {
      expect(migrated.schema).toBe(9);
      expect(
        migrated.periods.every(
          (period) => period.publishedAt === null && period.publishedBy === null,
        ),
      ).toBe(true);
      expect(migrated.submissions).toEqual(v5FromV1.submissions);
      expect(migrated.assessments).toEqual(v5FromV1.assessments);
      expect(migrated.evidenceAssessments).toEqual(v5FromV1.evidenceAssessments);
      expect(migrated.reviewEvents).toEqual(v5FromV1.reviewEvents);
      expect(migrated.auditEvents).toEqual(v5FromV1.auditEvents);
    }
  });

  it("adds fictional profiles and null snapshots when upgrading existing V5 data", () => {
    const current = migrateMockDb(v1);
    const v5 = structuredClone(current) as unknown as Record<string, unknown>;
    v5["schema"] = 5;
    delete v5["employeeProfiles"];
    (v5["submissions"] as Array<Record<string, unknown>>).forEach((submission) => {
      delete submission["assessmentProfileSnapshot"];
    });

    const migrated = migrateMockDb(v5);
    expect(migrated.employeeProfiles).toHaveLength(6);
    expect(migrated.employeeProfiles.find((profile) => profile.userId === "u_p1")).toMatchObject({
      userId: "u_p1",
      employeeId: "EMP-SAMPLE-01",
      fullName: "บุคลากรตัวอย่าง 01",
      email: "employee-01@example.test",
    });
    expect(migrated.submissions[0]?.assessmentProfileSnapshot).toBeNull();
  });

  it("upgrades V6 to V7, preserving legacy snapshots and unmapped facultyOrUnit", () => {
    const v7 = migrateMockDb(v1);
    const v6 = structuredClone(v7) as unknown as Record<string, unknown>;
    v6["schema"] = 6;
    delete v6["faculties"];
    delete v6["branches"];
    v6["employeeProfiles"] = (v6["employeeProfiles"] as Array<Record<string, unknown>>).map(
      (profile) => {
        const copy = { ...profile };
        delete copy["facultyId"];
        delete copy["facultyName"];
        delete copy["branchId"];
        delete copy["branchName"];
        delete copy["personnelCategory"];
        return copy;
      },
    );
    // Add an unmapped personnel user + profile to ensure no guessing occurs.
    (v6["users"] as Array<Record<string, unknown>>).push({
      id: "u_legacy_custom",
      name: "บุคลากรเดิม",
      email: "legacy@example.test",
      role: "personnel",
      department: "หน่วยงานเดิม",
      position: "นักวิชาการ",
    });
    (v6["employeeProfiles"] as Array<Record<string, unknown>>).push({
      userId: "u_legacy_custom",
      employeeId: "EMP-LEGACY-99",
      fullName: "บุคลากรเดิม",
      position: "นักวิชาการ",
      facultyOrUnit: "สำนักงานอธิการบดี (ข้อมูลเดิม)",
      employmentType: "พนักงานมหาวิทยาลัย",
      startDate: "2019-05-01",
      employmentStatus: "ปฏิบัติงาน",
      email: "legacy@example.test",
    });
    // Simulate a V6 submission with an existing V6 snapshot.
    const subs = v6["submissions"] as Array<Record<string, unknown>>;
    subs[0] = {
      ...subs[0],
      assessmentProfileSnapshot: {
        position: "ตำแหน่งเดิม ณ V6",
        facultyOrUnit: "หน่วยงานเดิม ณ V6",
      },
    };

    const migrated = migrateMockDb(v6);
    expect(migrated.schema).toBe(9);
    expect(migrated.faculties.length).toBeGreaterThanOrEqual(2);
    expect(migrated.branches.length).toBeGreaterThanOrEqual(3);

    const p1 = migrated.employeeProfiles.find((p) => p.userId === "u_p1");
    expect(p1).toMatchObject({
      facultyId: "fac_sci",
      branchId: "br_cs",
      personnelCategory: "academic",
    });
    const p6 = migrated.employeeProfiles.find((p) => p.userId === "u_p6");
    expect(p6).toMatchObject({
      facultyId: "fac_sci",
      branchId: "br_stat",
      personnelCategory: "support",
    });
    const unmapped = migrated.employeeProfiles.find((p) => p.userId === "u_legacy_custom");
    expect(unmapped).toMatchObject({
      facultyOrUnit: "สำนักงานอธิการบดี (ข้อมูลเดิม)",
      facultyId: null,
      facultyName: null,
      branchId: null,
      branchName: null,
      personnelCategory: "academic",
    });

    expect(migrated.submissions[0]?.assessmentProfileSnapshot).toEqual({
      position: "ตำแหน่งเดิม ณ V6",
      facultyOrUnit: "หน่วยงานเดิม ณ V6",
      facultyId: null,
      facultyName: null,
      branchId: null,
      branchName: null,
      personnelCategory: null,
    });
  });

  it("rejects invalid organization codes, branch references, and profile org references", () => {
    const valid = migrateMockDb(v1);

    const dupFacultyCode = structuredClone(valid);
    dupFacultyCode.faculties[1]!.code = dupFacultyCode.faculties[0]!.code;
    expect(() => migrateMockDb(dupFacultyCode)).toThrow(MockDbMigrationError);

    const badBranchFaculty = structuredClone(valid);
    badBranchFaculty.branches[0]!.facultyId = "fac_missing";
    expect(() => migrateMockDb(badBranchFaculty)).toThrow(MockDbMigrationError);

    const mismatchedProfileBranch = structuredClone(valid);
    mismatchedProfileBranch.employeeProfiles[0]!.facultyId = "fac_eng";
    mismatchedProfileBranch.employeeProfiles[0]!.facultyName = "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)";
    mismatchedProfileBranch.employeeProfiles[0]!.branchId = "br_cs"; // belongs to fac_sci
    expect(() => migrateMockDb(mismatchedProfileBranch)).toThrow(MockDbMigrationError);

    const dupActiveHr = structuredClone(valid);
    dupActiveHr.hrAssignments = [
      {
        id: "hr_1",
        userId: "u_p2",
        facultyId: "fac_sci",
        assignedBy: "u_admin",
        assignedAt: "2026-10-01T00:00:00.000Z",
        status: "active",
        revokedBy: null,
        revokedAt: null,
      },
      {
        id: "hr_2",
        userId: "u_p2",
        facultyId: "fac_sci",
        assignedBy: "u_admin",
        assignedAt: "2026-10-02T00:00:00.000Z",
        status: "active",
        revokedBy: null,
        revokedAt: null,
      },
    ];
    expect(() => migrateMockDb(dupActiveHr)).toThrow(MockDbMigrationError);

    const badHrFaculty = structuredClone(valid);
    badHrFaculty.hrAssignments = [
      {
        id: "hr_bad",
        userId: "u_p2",
        facultyId: "fac_missing",
        assignedBy: "u_admin",
        assignedAt: "2026-10-01T00:00:00.000Z",
        status: "active",
        revokedBy: null,
        revokedAt: null,
      },
    ];
    expect(() => migrateMockDb(badHrFaculty)).toThrow(MockDbMigrationError);
  });

  it("upgrades V7 to V8 with an empty hrAssignments collection without granting HR privileges", () => {
    const v8 = migrateMockDb(v1);
    const v7 = structuredClone(v8) as unknown as Record<string, unknown>;
    v7["schema"] = 7;
    delete v7["hrAssignments"];

    const migrated = migrateMockDb(v7);
    expect(migrated.schema).toBe(9);
    expect(migrated.hrAssignments).toEqual([]);
    expect(migrated.periodRosters).toEqual([]);
    expect(migrated.faculties).toEqual(v8.faculties);
    expect(migrated.employeeProfiles).toEqual(v8.employeeProfiles);
  });

  it("upgrades V8 to V9 with empty periodRosters and default academic eligibility", () => {
    const v9 = migrateMockDb(v1);
    const v8 = structuredClone(v9) as unknown as Record<string, unknown>;
    v8["schema"] = 8;
    delete v8["periodRosters"];
    v8["periods"] = (v8["periods"] as Array<Record<string, unknown>>).map((period) => {
      const copy = { ...period };
      delete copy["eligiblePersonnelCategories"];
      return copy;
    });

    const migrated = migrateMockDb(v8);
    expect(migrated.schema).toBe(9);
    expect(migrated.periodRosters).toEqual([]);
    expect(
      migrated.periods.every((p) => p.eligiblePersonnelCategories.join(",") === "academic"),
    ).toBe(true);
    expect(migrated.periods.map((p) => p.status)).toEqual(v9.periods.map((p) => p.status));
    expect(migrated.submissions).toEqual(v9.submissions);
  });

  it("rejects malformed draft/confirmed period rosters and duplicate roster users", () => {
    const valid = migrateMockDb(v1);
    const baseRoster = {
      id: "ros_1",
      periodId: "per_2570_2",
      status: "draft" as const,
      generatedAt: "2026-10-01T00:00:00.000Z",
      generatedBy: "u_admin",
      confirmedAt: null,
      confirmedBy: null,
      entries: [
        {
          userId: "u_p1",
          employeeId: "EMP-SAMPLE-01",
          fullName: "บุคลากรตัวอย่าง 01",
          facultyId: "fac_sci",
          facultyName: "คณะวิทยาศาสตร์ (ข้อมูลจำลอง)",
          branchId: "br_cs",
          branchName: "สาขาวิชาวิทยาการคอมพิวเตอร์ (ข้อมูลจำลอง)",
          personnelCategory: "academic" as const,
          included: true,
          source: "auto" as const,
          adjustmentReason: "",
          adjustedBy: null,
          adjustedAt: null,
        },
      ],
    };

    const draftWithConfirm = structuredClone(valid);
    draftWithConfirm.periodRosters = [{ ...baseRoster, confirmedAt: "2026-10-02T00:00:00.000Z" }];
    expect(() => migrateMockDb(draftWithConfirm)).toThrow(MockDbMigrationError);

    const confirmedMissingBy = structuredClone(valid);
    confirmedMissingBy.periodRosters = [
      { ...baseRoster, status: "confirmed", confirmedAt: "2026-10-02T00:00:00.000Z" },
    ];
    expect(() => migrateMockDb(confirmedMissingBy)).toThrow(MockDbMigrationError);

    const duplicateUser = structuredClone(valid);
    duplicateUser.periodRosters = [
      { ...baseRoster, entries: [baseRoster.entries[0]!, { ...baseRoster.entries[0]! }] },
    ];
    expect(() => migrateMockDb(duplicateUser)).toThrow(MockDbMigrationError);
  });

  it("rejects malformed V6 publication metadata", () => {
    const valid = migrateMockDb(v1);
    for (const patch of [
      { publishedAt: 123, publishedBy: "u_admin" },
      { publishedAt: "not-a-date", publishedBy: "u_admin" },
      { publishedAt: "2027-01-01T00:00:00.000Z", publishedBy: null },
      { publishedAt: null, publishedBy: "u_admin" },
    ]) {
      const malformed = structuredClone(valid);
      Object.assign(malformed.periods[0]!, patch);
      expect(() => migrateMockDb(malformed)).toThrow(MockDbMigrationError);
    }
  });

  it("migrates the frozen pre-Phase-2.1 fixture and preserves contributorRole as a fact", () => {
    const migrated = migrateMockDb(frozenV1Fixture);
    const workloadEntry = migrated.workloadEntries.find((entry) => entry.id === "legacy-entry");
    const snapshot = migrated.legacyAssessmentSnapshots.find(
      (item) => item.workloadEntryId === "legacy-entry",
    );
    expect(workloadEntry?.participationFacts).toEqual({ participationRole: "co" });
    expect(workloadEntry?.attachments[0]?.id).toBe("legacy-attachment");
    expect(snapshot?.scoreInput.contributorRole).toBe("co");
    expect(snapshot?.proposedScore).toBe(7);
    expect(snapshot?.review.reviewerId).toBe("u_rev");
    expect(
      migrated.assessments.find((assessment) => assessment.workloadEntryId === "legacy-entry")
        ?.score,
    ).toBe(1);
    expect(migrated.users.find((user) => user.id === "u_rev")?.role).toBe("admin");
    expect(migrated.reviewEvents[0]?.actorId).toBe("u_rev");
    expect(migrated.auditEvents[0]?.actorId).toBe("u_rev");
  });

  it("exposes the migrated participation role in the Personnel read model only as factual data", async () => {
    const kv = memoryKeyValueStore();
    kv.set(MOCK_DB_KEY, JSON.stringify(frozenV1Fixture));
    const service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => "legacy-person",
    });
    const view = await service.getPersonnelWorkloadView("legacy-submission");
    expect(view.entries[0]?.participationFacts).toEqual({ participationRole: "co" });
    expect(view.entries[0]).not.toHaveProperty("proposedScore");
    expect(view.entries[0]).not.toHaveProperty("scoreInput");
    expect(view.entries[0]).not.toHaveProperty("review");
    expect(view).not.toHaveProperty("assessments");
    expect(view).not.toHaveProperty("history");
  });

  it("upgrades earlier V2 records with empty archive collections without changing history", () => {
    const earlierV2 = migrateMockDb(frozenV1Fixture);
    const snapshot = structuredClone(earlierV2.legacyAssessmentSnapshots);
    const compatible = structuredClone(earlierV2) as unknown as Record<string, unknown>;
    delete compatible["archivedWorkloadEntries"];
    delete compatible["archivedAttachments"];
    delete compatible["knowledgeCategories"];
    delete compatible["knowledgeArticles"];
    delete compatible["knowledgeAttachments"];
    compatible["schema"] = 2;
    const upgraded = migrateMockDb(compatible);
    expect(upgraded.archivedWorkloadEntries).toEqual([]);
    expect(upgraded.archivedAttachments).toEqual([]);
    expect(upgraded.legacyAssessmentSnapshots).toEqual(snapshot);
  });

  it("rejects structurally invalid V1 data without normalizing it", () => {
    const invalid = structuredClone(frozenV1Fixture) as unknown as {
      schema: number;
      entries: Array<Record<string, unknown>>;
    };
    delete invalid.entries[0]?.["scoreInput"];
    expect(() => migrateMockDb(invalid)).toThrow(MockDbMigrationError);
  });

  it("rejects evidence assessments with broken references or invalid cycles", () => {
    const valid = migrateMockDb(frozenV1Fixture);
    const makeWithEvidence = (): MockDb => {
      const db = structuredClone(valid);
      db.evidenceAssessments = [
        {
          id: "evidence-assessment",
          submissionId: "legacy-submission",
          workloadEntryId: "legacy-entry",
          attachmentId: "legacy-attachment",
          cycle: 1,
          status: "verified",
          reason: "",
          reviewerId: "u_rev",
          assessedAt: "2025-06-02T00:00:00.000Z",
        },
      ];
      return db;
    };

    const missingSubmission = makeWithEvidence();
    missingSubmission.evidenceAssessments[0]!.submissionId = "missing-submission";
    expect(() => migrateMockDb(missingSubmission)).toThrow(MockDbMigrationError);

    const missingEntry = makeWithEvidence();
    missingEntry.evidenceAssessments[0]!.workloadEntryId = "missing-entry";
    expect(() => migrateMockDb(missingEntry)).toThrow(MockDbMigrationError);

    const missingAttachment = makeWithEvidence();
    missingAttachment.evidenceAssessments[0]!.attachmentId = "missing-attachment";
    expect(() => migrateMockDb(missingAttachment)).toThrow(MockDbMigrationError);

    const mismatchedEntry = makeWithEvidence();
    const originalEntry = mismatchedEntry.workloadEntries[0];
    if (!originalEntry) throw new Error("fixture entry missing");
    mismatchedEntry.workloadEntries.push({
      ...structuredClone(originalEntry),
      id: "other-entry",
      attachments: [],
    });
    mismatchedEntry.evidenceAssessments[0]!.workloadEntryId = "other-entry";
    expect(() => migrateMockDb(mismatchedEntry)).toThrow(MockDbMigrationError);

    const otherSubmission = makeWithEvidence();
    otherSubmission.submissions.push({
      ...otherSubmission.submissions[0]!,
      id: "other-submission",
    });
    otherSubmission.evidenceAssessments[0]!.submissionId = "other-submission";
    expect(() => migrateMockDb(otherSubmission)).toThrow(MockDbMigrationError);

    for (const cycle of [0, -1, 1.5]) {
      const invalidCycle = makeWithEvidence();
      invalidCycle.evidenceAssessments[0]!.cycle = cycle;
      expect(() => migrateMockDb(invalidCycle)).toThrow(MockDbMigrationError);
    }
  });

  it("does not overwrite malformed persisted data with seed data", async () => {
    const kv = memoryKeyValueStore();
    const raw = "{not valid json";
    kv.set(MOCK_DB_KEY, raw);
    const service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => "u_admin",
    });

    await expect(service.listPeriods()).rejects.toMatchObject({ name: "MockDbMigrationError" });
    expect(kv.get(MOCK_DB_KEY)).toBe(raw);
  });

  it("preserves structurally invalid V1 LocalStorage data", async () => {
    const invalid = structuredClone(frozenV1Fixture) as unknown as {
      entries: Array<Record<string, unknown>>;
    };
    delete invalid.entries[0]?.["scoreInput"];
    const kv = memoryKeyValueStore();
    const raw = JSON.stringify(invalid);
    kv.set(MOCK_DB_KEY, raw);
    const service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => "u_rev",
    });
    await expect(service.listPeriods()).rejects.toMatchObject({ name: "MockDbMigrationError" });
    expect(kv.get(MOCK_DB_KEY)).toBe(raw);
  });

  it("keeps the original V1 LocalStorage value when writing migrated data fails", async () => {
    const storage = memoryKeyValueStore();
    const raw = JSON.stringify(frozenV1Fixture);
    storage.set(MOCK_DB_KEY, raw);
    const kv = {
      get: (key: string) => storage.get(key),
      set: () => {
        throw new Error("simulated storage write failure");
      },
      remove: (key: string) => storage.remove(key),
    };
    const service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => "u_rev",
    });
    await expect(service.listPeriods()).rejects.toMatchObject({ name: "MockDbMigrationError" });
    expect(storage.get(MOCK_DB_KEY)).toBe(raw);
  });

  it("persists a validated latest database when loading legacy records", async () => {
    const kv = memoryKeyValueStore();
    const files = memoryFileStore();
    kv.set(MOCK_DB_KEY, JSON.stringify(v1));
    const attachmentId = v1.entries.find((entry) => entry.attachments.length > 0)?.attachments[0]
      ?.id;
    if (!attachmentId) throw new Error("seed has no attachment");
    const attachmentBlob = new Blob(["existing attachment"]);
    await files.put(attachmentId, attachmentBlob);
    const service = createMockService({
      kv,
      files,
      getActorId: () => "u_admin",
    });

    await service.listPeriods();
    const persisted = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    expect(persisted.schema).toBe(9);
    expect(persisted.workloadEntries).toHaveLength(v1.entries.length);
    expect(persisted.legacyAssessmentSnapshots).toHaveLength(v1.entries.length);
    expect(persisted.auditEvents).toEqual(v1.auditEvents);
    expect(await files.get(attachmentId)).toBe(attachmentBlob);
  });

  it("upgrades V2 to V4 while preserving earlier data and existing IndexedDB files", async () => {
    const migratedV1 = migrateMockDb(frozenV1Fixture);
    const {
      knowledgeCategories: _categories,
      knowledgeArticles: _articles,
      knowledgeAttachments: _knowledgeAttachments,
      employeeProfiles: _employeeProfiles,
      ...v2Data
    } = migratedV1;
    const v2 = { ...v2Data, schema: 2 as const };
    const kv = memoryKeyValueStore();
    const files = memoryFileStore();
    const raw = JSON.stringify(v2);
    kv.set(MOCK_DB_KEY, raw);
    const existingBlob = new Blob(["Phase 2.1 attachment"]);
    await files.put("legacy-attachment", existingBlob);
    const service = createMockService({
      kv,
      files,
      getActorId: () => "u_rev",
    });

    await service.listPeriods();
    const upgraded = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    expect(upgraded.schema).toBe(9);
    expect(upgraded.workloadEntries).toEqual(v2.workloadEntries);
    expect(upgraded.assessments).toEqual(v2.assessments);
    expect(upgraded.evidenceAssessments).toEqual(v2.evidenceAssessments);
    expect(upgraded.legacyAssessmentSnapshots).toEqual(v2.legacyAssessmentSnapshots);
    expect(upgraded.reviewEvents).toEqual(v2.reviewEvents);
    expect(upgraded.auditEvents).toEqual(v2.auditEvents);
    expect(upgraded.knowledgeCategories).toEqual([]);
    expect(upgraded.knowledgeArticles).toEqual([]);
    expect(upgraded.knowledgeAttachments).toEqual([]);
    expect(await files.get("legacy-attachment")).toBe(existingBlob);
  });

  it("adds a null cover image when migrating V3 articles to V4", () => {
    const schema3 = structuredClone(buildSeed(1)) as unknown as Record<string, unknown>;
    schema3["schema"] = 3;
    schema3["knowledgeCategories"] = [
      {
        id: "cover-category",
        name: "Guide",
        description: "",
        sortOrder: 0,
        createdAt: "2025-01-01T00:00:00.000Z",
        updatedAt: "2025-01-01T00:00:00.000Z",
        createdBy: "u_admin",
        updatedBy: "u_admin",
      },
    ];
    schema3["knowledgeArticles"] = [
      {
        id: "cover-article",
        title: "Guide",
        type: "guide",
        categoryId: "cover-category",
        richTextContent: { type: "doc", content: [] },
        status: "draft",
        isFeatured: false,
        attachmentIds: [],
        publishedAt: null,
        archivedAt: null,
        createdAt: "2025-01-01T00:00:00.000Z",
        updatedAt: "2025-01-01T00:00:00.000Z",
        createdBy: "u_admin",
        updatedBy: "u_admin",
      },
    ];

    const upgraded = migrateMockDb(schema3);

    expect(upgraded.schema).toBe(9);
    expect(upgraded.knowledgeArticles[0]?.coverImage).toBeNull();
  });
  it("rejects V3 data when knowledgeArticles is not an array", () => {
    const schema3 = structuredClone(buildSeed(1)) as unknown as Record<string, unknown>;
    schema3["schema"] = 3;
    schema3["knowledgeCategories"] = [];
    schema3["knowledgeArticles"] = { invalid: true };

    expect(() => migrateMockDb(schema3)).toThrow();
  });

  it("rejects V3 data when a knowledge article is not an object", () => {
    const schema3 = structuredClone(buildSeed(1)) as unknown as Record<string, unknown>;
    schema3["schema"] = 3;
    schema3["knowledgeCategories"] = [];
    schema3["knowledgeArticles"] = [null];

    expect(() => migrateMockDb(schema3)).toThrow();
  });

  it("rejects invalid V4 cover MIME types and files larger than 5 MB", () => {
    const valid = migrateMockDb(frozenV1Fixture);
    const article = {
      id: "cover-article",
      title: "Guide",
      type: "guide",
      categoryId: "cover-category",
      richTextContent: { type: "doc", content: [] },
      status: "draft",
      isFeatured: false,
      attachmentIds: [],
      coverImage: {
        blobKey: "knowledge:cover:cover-article:cover-id",
        fileName: "cover.png",
        mimeType: "image/png",
        size: 12,
        uploadedAt: "2025-01-01T00:00:00.000Z",
        uploadedBy: "legacy-person",
      },
      publishedAt: null,
      archivedAt: null,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
      createdBy: "legacy-person",
      updatedBy: "legacy-person",
    };
    const category = {
      id: "cover-category",
      name: "Guide",
      description: "",
      sortOrder: 0,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
      createdBy: "legacy-person",
      updatedBy: "legacy-person",
    };
    const withCover = () => {
      const db = structuredClone(valid) as unknown as Record<string, unknown>;
      db["knowledgeCategories"] = [category];
      db["knowledgeArticles"] = [structuredClone(article)];
      return db;
    };
    const invalidMime = withCover();
    const mimeArticle = (invalidMime["knowledgeArticles"] as Array<Record<string, unknown>>)[0]!;
    (mimeArticle["coverImage"] as Record<string, unknown>)["mimeType"] = "image/gif";
    expect(() => migrateMockDb(invalidMime)).toThrow(MockDbMigrationError);

    const oversized = withCover();
    const oversizedArticle = (oversized["knowledgeArticles"] as Array<Record<string, unknown>>)[0]!;
    (oversizedArticle["coverImage"] as Record<string, unknown>)["size"] = 5 * 1024 * 1024 + 1;
    expect(() => migrateMockDb(oversized)).toThrow(MockDbMigrationError);
  });

  it("leaves V2 data untouched when the Knowledge migration has broken references", async () => {
    const migratedV1 = migrateMockDb(frozenV1Fixture);
    const {
      knowledgeCategories: _categories,
      knowledgeArticles: _articles,
      knowledgeAttachments: _knowledgeAttachments,
      ...v2Data
    } = migratedV1;
    const invalidV2 = {
      ...v2Data,
      schema: 2,
      knowledgeCategories: [],
      knowledgeArticles: [],
      knowledgeAttachments: [
        {
          id: "orphan-attachment",
          articleId: "missing-article",
          fileName: "orphan.pdf",
          mimeType: "application/pdf",
          size: 1,
          blobKey: "knowledge:orphan",
          uploadedAt: "2025-01-01T00:00:00.000Z",
          uploadedBy: "legacy-person",
        },
      ],
    };
    const kv = memoryKeyValueStore();
    const raw = JSON.stringify(invalidV2);
    kv.set(MOCK_DB_KEY, raw);
    const service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => "u_rev",
    });

    await expect(service.listPeriods()).rejects.toMatchObject({ name: "MockDbMigrationError" });
    expect(kv.get(MOCK_DB_KEY)).toBe(raw);
  });

  it("returns separate Personnel and Admin read models", async () => {
    let actorId: string | null = "u_admin";
    const service = createMockService({
      kv: memoryKeyValueStore(),
      files: memoryFileStore(),
      getActorId: () => actorId,
    });

    await expect(service.getPersonnelWorkloadView("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    actorId = "u_p1";
    const personnel = await service.getPersonnelWorkloadView("sub_p1");
    expect(personnel.entries[0]).not.toHaveProperty("proposedScore");
    expect(personnel.entries[0]).not.toHaveProperty("scoreInput");
    expect(personnel.entries[0]).not.toHaveProperty("review");
    expect(personnel).not.toHaveProperty("assessments");
    expect(personnel.evidenceAssessments).toEqual([]);
    expect(personnel).not.toHaveProperty("history");
    expect(personnel.nodes.every((node) => !("conditions" in node.notes))).toBe(true);
    expect(personnel.nodes.every((node) => !("remarks" in node.notes))).toBe(true);
    expect(personnel.nodes.every((node) => !("scoring" in node))).toBe(true);
    await expect(service.getPersonnelWorkloadView("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getAdminAssessmentView("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    actorId = "u_admin";
    const admin = await service.getAdminAssessmentView("sub_p2");
    expect(admin).toHaveProperty("assessments");
    expect(admin).toHaveProperty("evidenceAssessments");
    expect(admin).toHaveProperty("legacyHistory");

    actorId = null;
    await expect(service.getPersonnelWorkloadView("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getAdminAssessmentView("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
