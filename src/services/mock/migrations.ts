import { emptyScoreInput, pendingReview } from "@/domain/factories";
import { PARTICIPATION_ROLE_FACT_ID } from "@/domain/types";
import type {
  AssessmentNode,
  AssessmentProfileSnapshot,
  AssessmentRecord,
  AssessmentVersion,
  AuditEvent,
  Branch,
  EntryDecision,
  EntryReview,
  EntryScoreInput,
  EmployeeProfile,
  EvaluationPeriod,
  EvidenceAssessment,
  Faculty,
  HistoricalAttachment,
  HrFacultyAssignment,
  Id,
  LegacyAssessmentSnapshot,
  PeriodRoster,
  PersonnelCategory,
  ReviewEvent,
  Role,
  Submission,
  User,
  WorkEntry,
  WorkloadEntry,
} from "@/domain/types";
import type {
  KnowledgeArticle,
  KnowledgeArticleType,
  KnowledgeAttachment,
  KnowledgeCategory,
} from "@/domain/knowledge";
import {
  KNOWLEDGE_COVER_BLOB_PREFIX,
  KNOWLEDGE_COVER_MAX_BYTES,
  KNOWLEDGE_COVER_MIME_TYPES,
  isKnowledgeRichTextDocument,
} from "@/domain/knowledge";

type LegacyUser = Omit<User, "role"> & { role: Role | "reviewer" };
type LegacyPeriod = Omit<
  EvaluationPeriod,
  "publishedAt" | "publishedBy" | "eligiblePersonnelCategories"
>;

export interface MockDbV1 {
  schema: 1;
  users: LegacyUser[];
  periods: LegacyPeriod[];
  versions: AssessmentVersion[];
  nodes: AssessmentNode[];
  submissions: Submission[];
  entries: WorkEntry[];
  reviewEvents: ReviewEvent[];
  auditEvents: AuditEvent[];
}

export interface LegacyEntryAssessmentState {
  workloadEntryId: Id;
  scoreInput: EntryScoreInput;
  proposedScore: number;
  review: EntryReview;
}

export interface MockDb {
  schema: 9;
  users: User[];
  faculties: Faculty[];
  branches: Branch[];
  employeeProfiles: EmployeeProfile[];
  hrAssignments: HrFacultyAssignment[];
  periods: EvaluationPeriod[];
  periodRosters: PeriodRoster[];
  versions: AssessmentVersion[];
  nodes: AssessmentNode[];
  submissions: Submission[];
  workloadEntries: WorkloadEntry[];
  archivedWorkloadEntries: WorkloadEntry[];
  archivedAttachments: HistoricalAttachment[];
  assessments: AssessmentRecord[];
  evidenceAssessments: EvidenceAssessment[];
  legacyAssessmentSnapshots: LegacyAssessmentSnapshot[];
  legacyEntryStates: LegacyEntryAssessmentState[];
  reviewEvents: ReviewEvent[];
  auditEvents: AuditEvent[];
  knowledgeCategories: KnowledgeCategory[];
  knowledgeArticles: KnowledgeArticle[];
  knowledgeAttachments: KnowledgeAttachment[];
}

type LegacyPeriodV8 = Omit<EvaluationPeriod, "eligiblePersonnelCategories"> & {
  eligiblePersonnelCategories?: PersonnelCategory[];
};

type MockDbV8 = Omit<MockDb, "schema" | "periods" | "periodRosters"> & {
  schema: 8;
  periods: LegacyPeriodV8[];
  periodRosters?: PeriodRoster[];
};

type MockDbV7 = Omit<MockDbV8, "schema" | "hrAssignments"> & {
  schema: 7;
  hrAssignments?: HrFacultyAssignment[];
};

type LegacyEmployeeProfileV6 = Omit<
  EmployeeProfile,
  "facultyId" | "facultyName" | "branchId" | "branchName" | "personnelCategory"
> & {
  facultyId?: Id | null;
  facultyName?: string | null;
  branchId?: Id | null;
  branchName?: string | null;
  personnelCategory?: PersonnelCategory;
};

type LegacyAssessmentProfileSnapshotV6 = Pick<
  AssessmentProfileSnapshot,
  "position" | "facultyOrUnit"
> &
  Partial<AssessmentProfileSnapshot>;

type LegacySubmissionV6 = Omit<Submission, "assessmentProfileSnapshot"> & {
  assessmentProfileSnapshot?: LegacyAssessmentProfileSnapshotV6 | null;
};

type MockDbV6 = Omit<
  MockDbV8,
  "schema" | "faculties" | "branches" | "employeeProfiles" | "submissions" | "hrAssignments"
> & {
  schema: 6;
  faculties?: Faculty[];
  branches?: Branch[];
  employeeProfiles: LegacyEmployeeProfileV6[];
  submissions: LegacySubmissionV6[];
};

type MockDbV5 = Omit<MockDbV6, "schema" | "employeeProfiles"> & {
  schema: 5;
  employeeProfiles?: LegacyEmployeeProfileV6[];
};

/** V3 knowledge articles predate the cover image field. */
type KnowledgeArticleV3 = Omit<KnowledgeArticle, "coverImage">;

type MockDbV3 = Omit<
  MockDbV8,
  "schema" | "knowledgeArticles" | "employeeProfiles" | "faculties" | "branches" | "hrAssignments"
> & {
  schema: 3;
  knowledgeArticles: KnowledgeArticleV3[];
};

type MockDbV2 = Omit<
  MockDbV3,
  "schema" | "knowledgeCategories" | "knowledgeArticles" | "knowledgeAttachments"
> & { schema: 2 };

export type MockRuntimeDb = Omit<MockDb, "workloadEntries"> & {
  entries: WorkEntry[];
  workloadFacts: Record<Id, WorkloadEntry["participationFacts"]>;
};

export class MockDbMigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MockDbMigrationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new MockDbMigrationError(message);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}

function assertArray(value: unknown, field: string): asserts value is unknown[] {
  assert(Array.isArray(value), `ฐานข้อมูลไม่ถูกต้อง: ${field} ต้องเป็นรายการ`);
}

function assertString(value: unknown, field: string): asserts value is string {
  assert(typeof value === "string", `ฐานข้อมูลไม่ถูกต้อง: ${field} ต้องเป็นข้อความ`);
}

function assertNullableString(value: unknown, field: string): asserts value is string | null {
  assert(value === null || typeof value === "string", `ฐานข้อมูลไม่ถูกต้อง: ${field}`);
}

function assertNumber(value: unknown, field: string): asserts value is number {
  assert(typeof value === "number" && Number.isFinite(value), `ฐานข้อมูลไม่ถูกต้อง: ${field}`);
}

function assertNullableNumber(value: unknown, field: string): asserts value is number | null {
  assert(
    value === null || (typeof value === "number" && Number.isFinite(value)),
    `ฐานข้อมูลไม่ถูกต้อง: ${field}`,
  );
}

function assertDecision(value: unknown, field: string): asserts value is EntryDecision {
  assert(
    value === "pending" || value === "approved" || value === "rejected" || value === "revision",
    `ฐานข้อมูลไม่ถูกต้อง: ${field}`,
  );
}

function assertRole(value: unknown, field: string): asserts value is Role | "reviewer" {
  assert(
    value === "admin" || value === "personnel" || value === "reviewer",
    `ฐานข้อมูลไม่ถูกต้อง: ${field}`,
  );
}

function assertReview(value: unknown, field: string): asserts value is EntryReview {
  assert(isRecord(value), `ฐานข้อมูลไม่ถูกต้อง: ${field}`);
  assertDecision(value["decision"], `${field}.decision`);
  assertNullableNumber(value["approvedScore"], `${field}.approvedScore`);
  assertString(value["comment"], `${field}.comment`);
  assertNullableString(value["reviewerId"], `${field}.reviewerId`);
  assertNullableString(value["decidedAt"], `${field}.decidedAt`);
}

function assertScoreInput(value: unknown, field: string): asserts value is EntryScoreInput {
  assert(isRecord(value), `ฐานข้อมูลไม่ถูกต้อง: ${field}`);
  assertNullableString(value["optionId"], `${field}.optionId`);
  assert(
    value["contributorRole"] === null ||
      value["contributorRole"] === "main" ||
      value["contributorRole"] === "co",
    `ฐานข้อมูลไม่ถูกต้อง: ${field}.contributorRole`,
  );
  assertNullableNumber(value["manual"], `${field}.manual`);
}

function assertV1(input: unknown): asserts input is MockDbV1 {
  assert(isRecord(input), "ฐานข้อมูลไม่ถูกต้อง: root ต้องเป็นวัตถุ");
  const expected = [
    "schema",
    "users",
    "periods",
    "versions",
    "nodes",
    "submissions",
    "entries",
    "reviewEvents",
    "auditEvents",
  ];
  assert(input["schema"] === 1, "ไม่รองรับ schema ของฐานข้อมูลเดิม");
  assert(
    Object.keys(input).every((key) => expected.includes(key)),
    "ฐานข้อมูล V1 มีข้อมูลส่วนขยายที่ไม่รู้จัก จึงหยุด migration เพื่อรักษาข้อมูลเดิม",
  );
  for (const field of expected.slice(1)) assertArray(input[field], field);
  const users = input["users"];
  const periods = input["periods"];
  const versions = input["versions"];
  const nodes = input["nodes"];
  const submissions = input["submissions"];
  const entries = input["entries"];
  const reviewEvents = input["reviewEvents"];
  const auditEvents = input["auditEvents"];
  assertArray(users, "users");
  assertArray(periods, "periods");
  assertArray(versions, "versions");
  assertArray(nodes, "nodes");
  assertArray(submissions, "submissions");
  assertArray(entries, "entries");
  assertArray(reviewEvents, "reviewEvents");
  assertArray(auditEvents, "auditEvents");

  for (const [index, rawUser] of users.entries()) {
    assert(isRecord(rawUser), `ฐานข้อมูลไม่ถูกต้อง: users[${index}]`);
    assertString(rawUser["id"], `users[${index}].id`);
    assertRole(rawUser["role"], `users[${index}].role`);
  }
  for (const [index, rawSubmission] of submissions.entries()) {
    assert(isRecord(rawSubmission), `ฐานข้อมูลไม่ถูกต้อง: submissions[${index}]`);
    assertString(rawSubmission["id"], `submissions[${index}].id`);
    assertString(rawSubmission["periodId"], `submissions[${index}].periodId`);
    assertString(rawSubmission["versionId"], `submissions[${index}].versionId`);
    assertString(rawSubmission["userId"], `submissions[${index}].userId`);
  }
  for (const [index, rawEntry] of entries.entries()) {
    assert(isRecord(rawEntry), `ฐานข้อมูลไม่ถูกต้อง: entries[${index}]`);
    const expectedEntryFields = [
      "id",
      "submissionId",
      "nodeId",
      "values",
      "scoreInput",
      "proposedScore",
      "note",
      "attachments",
      "review",
      "createdAt",
      "updatedAt",
    ];
    assert(
      Object.keys(rawEntry).every((key) => expectedEntryFields.includes(key)),
      `entries[${index}] มีข้อมูลส่วนขยายที่ไม่รู้จัก จึงหยุด migration เพื่อรักษาข้อมูลเดิม`,
    );
    assertString(rawEntry["id"], `entries[${index}].id`);
    assertString(rawEntry["submissionId"], `entries[${index}].submissionId`);
    assertString(rawEntry["nodeId"], `entries[${index}].nodeId`);
    assert(isRecord(rawEntry["values"]), `ฐานข้อมูลไม่ถูกต้อง: entries[${index}].values`);
    assertScoreInput(rawEntry["scoreInput"], `entries[${index}].scoreInput`);
    assertNumber(rawEntry["proposedScore"], `entries[${index}].proposedScore`);
    assertString(rawEntry["note"], `entries[${index}].note`);
    assertArray(rawEntry["attachments"], `entries[${index}].attachments`);
    assertReview(rawEntry["review"], `entries[${index}].review`);
    assertString(rawEntry["createdAt"], `entries[${index}].createdAt`);
    assertString(rawEntry["updatedAt"], `entries[${index}].updatedAt`);
  }
  for (const [index, rawNode] of nodes.entries()) {
    assert(isRecord(rawNode), `ฐานข้อมูลไม่ถูกต้อง: nodes[${index}]`);
    assertString(rawNode["id"], `nodes[${index}].id`);
  }
  for (const [field, collection] of [
    ["periods", periods],
    ["versions", versions],
    ["reviewEvents", reviewEvents],
    ["auditEvents", auditEvents],
  ] as const) {
    for (const [index, item] of collection.entries()) {
      assert(isRecord(item), `ฐานข้อมูลไม่ถูกต้อง: ${field}[${index}]`);
      assertString(item["id"], `${field}[${index}].id`);
    }
  }
}

function meaningfulReview(review: EntryReview): boolean {
  return (
    review.decision !== "pending" ||
    review.approvedScore !== null ||
    review.comment !== "" ||
    review.reviewerId !== null ||
    review.decidedAt !== null
  );
}

function assessmentFromLegacy(entry: WorkEntry, submission: Submission): AssessmentRecord | null {
  if (!meaningfulReview(entry.review)) return null;
  return {
    id: `legacy-assessment-${entry.id}`,
    submissionId: submission.id,
    workloadEntryId: entry.id,
    cycle: 1,
    score: entry.review.approvedScore,
    status: entry.review.decision,
    reviewerId: entry.review.reviewerId,
    assessedAt: entry.review.decidedAt,
    reason: entry.review.comment,
    rubricVersionId: submission.versionId,
    supersedesAssessmentId: null,
    origin: "legacy-v1",
  };
}

const SAMPLE_FACULTIES: Faculty[] = [
  { id: "fac_sci", code: "SCI", name: "คณะวิทยาศาสตร์ (ข้อมูลจำลอง)" },
  { id: "fac_eng", code: "ENG", name: "คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)" },
];

const SAMPLE_BRANCHES: Branch[] = [
  {
    id: "br_cs",
    facultyId: "fac_sci",
    code: "CS",
    name: "สาขาวิชาวิทยาการคอมพิวเตอร์ (ข้อมูลจำลอง)",
  },
  {
    id: "br_math",
    facultyId: "fac_sci",
    code: "MATH",
    name: "สาขาวิชาคณิตศาสตร์ (ข้อมูลจำลอง)",
  },
  {
    id: "br_stat",
    facultyId: "fac_sci",
    code: "STAT",
    name: "สาขาวิชาสถิติ (ข้อมูลจำลอง)",
  },
  {
    id: "br_ce",
    facultyId: "fac_eng",
    code: "CE",
    name: "สาขาวิชาวิศวกรรมคอมพิวเตอร์ (ข้อมูลจำลอง)",
  },
];

const SEED_PROFILE_ORG_MAP: Record<
  Id,
  { facultyId: Id; branchId: Id; personnelCategory: PersonnelCategory; employmentType: string }
> = {
  u_p1: {
    facultyId: "fac_sci",
    branchId: "br_cs",
    personnelCategory: "academic",
    employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  },
  u_p2: {
    facultyId: "fac_sci",
    branchId: "br_cs",
    personnelCategory: "academic",
    employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  },
  u_p3: {
    facultyId: "fac_sci",
    branchId: "br_math",
    personnelCategory: "academic",
    employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  },
  u_p4: {
    facultyId: "fac_sci",
    branchId: "br_stat",
    personnelCategory: "academic",
    employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  },
  u_p5: {
    facultyId: "fac_sci",
    branchId: "br_math",
    personnelCategory: "academic",
    employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  },
  u_p6: {
    facultyId: "fac_sci",
    branchId: "br_stat",
    personnelCategory: "support",
    employmentType: "สายสนับสนุน (ข้อมูลจำลอง)",
  },
};

function resolveOrgMapping(
  userId: Id,
  facultiesById: Map<Id, Faculty>,
  branchesById: Map<Id, Branch>,
): {
  facultyId: Id | null;
  facultyName: string | null;
  branchId: Id | null;
  branchName: string | null;
  personnelCategory: PersonnelCategory;
} {
  const mapped = SEED_PROFILE_ORG_MAP[userId];
  if (!mapped) {
    return {
      facultyId: null,
      facultyName: null,
      branchId: null,
      branchName: null,
      personnelCategory: "academic",
    };
  }
  const faculty = facultiesById.get(mapped.facultyId);
  const branch = branchesById.get(mapped.branchId);
  return {
    facultyId: faculty?.id ?? null,
    facultyName: faculty?.name ?? null,
    branchId: branch?.id ?? null,
    branchName: branch?.name ?? null,
    personnelCategory: mapped.personnelCategory,
  };
}

export function migrateMockDb(input: unknown): MockDb {
  assert(isRecord(input), "ไม่สามารถอ่านฐานข้อมูลได้: รูปแบบ root ไม่ถูกต้อง");
  if (input["schema"] === 9) {
    const compatible = structuredClone(input);
    validateMockDb(compatible);
    return compatible;
  }
  if (input["schema"] === 8) {
    const compatible = structuredClone(input) as MockDbV8;
    assertArray(compatible.periods, "periods");
    const periodRosters = compatible.periodRosters ? structuredClone(compatible.periodRosters) : [];
    assertArray(periodRosters, "periodRosters");
    const upgraded: MockDb = {
      ...compatible,
      schema: 9 as const,
      periods: compatible.periods.map((period, index) => {
        assert(isRecord(period), `ฐานข้อมูลไม่ถูกต้อง: periods[${index}]`);
        return {
          ...period,
          eligiblePersonnelCategories:
            period.eligiblePersonnelCategories ?? (["academic"] as PersonnelCategory[]),
        };
      }),
      periodRosters,
    };
    validateMockDb(upgraded);
    return upgraded;
  }
  if (input["schema"] === 7) {
    const compatible = structuredClone(input) as MockDbV7;
    assertArray(compatible.users, "users");
    assertArray(compatible.faculties, "faculties");
    const hrAssignments = compatible.hrAssignments ? structuredClone(compatible.hrAssignments) : [];
    assertArray(hrAssignments, "hrAssignments");
    const upgraded: MockDbV8 = {
      ...compatible,
      schema: 8 as const,
      hrAssignments,
    };
    return migrateMockDb(upgraded);
  }
  if (input["schema"] === 6) {
    const compatible = structuredClone(input) as MockDbV6;
    assertArray(compatible.employeeProfiles, "employeeProfiles");
    assertArray(compatible.submissions, "submissions");
    const faculties = structuredClone(compatible.faculties ?? SAMPLE_FACULTIES);
    const branches = structuredClone(compatible.branches ?? SAMPLE_BRANCHES);
    assertArray(faculties, "faculties");
    assertArray(branches, "branches");
    const facultiesById = new Map(faculties.map((item) => [item.id, item]));
    const branchesById = new Map(branches.map((item) => [item.id, item]));

    const upgraded: MockDbV7 = {
      ...compatible,
      schema: 7 as const,
      faculties,
      branches,
      employeeProfiles: compatible.employeeProfiles.map((profile, index) => {
        assert(isRecord(profile), `ฐานข้อมูลไม่ถูกต้อง: employeeProfiles[${index}]`);
        assertString(profile["userId"], `employeeProfiles[${index}].userId`);
        const hasExistingFaculty = "facultyId" in profile && profile["facultyId"] !== undefined;
        if (hasExistingFaculty) {
          const facultyId = profile.facultyId ?? null;
          const branchId = profile.branchId ?? null;
          return {
            ...profile,
            facultyId,
            facultyName:
              profile.facultyName ??
              (facultyId ? (facultiesById.get(facultyId)?.name ?? null) : null),
            branchId,
            branchName:
              profile.branchName ?? (branchId ? (branchesById.get(branchId)?.name ?? null) : null),
            personnelCategory: profile.personnelCategory ?? "academic",
          };
        }
        const mapped = resolveOrgMapping(profile.userId, facultiesById, branchesById);
        return {
          ...profile,
          facultyId: mapped.facultyId,
          facultyName: mapped.facultyName,
          branchId: mapped.branchId,
          branchName: mapped.branchName,
          personnelCategory: profile.personnelCategory ?? mapped.personnelCategory,
        };
      }),
      submissions: compatible.submissions.map((submission, index) => {
        assert(isRecord(submission), `ฐานข้อมูลไม่ถูกต้อง: submissions[${index}]`);
        const snapshot = submission.assessmentProfileSnapshot ?? null;
        if (snapshot === null) {
          return { ...submission, assessmentProfileSnapshot: null };
        }
        assert(isRecord(snapshot), `assessment profile snapshot ไม่ถูกต้อง: ${submission.id}`);
        assertString(
          snapshot["position"],
          `submissions[${index}].assessmentProfileSnapshot.position`,
        );
        assertString(
          snapshot["facultyOrUnit"],
          `submissions[${index}].assessmentProfileSnapshot.facultyOrUnit`,
        );
        return {
          ...submission,
          assessmentProfileSnapshot: {
            position: snapshot.position,
            facultyOrUnit: snapshot.facultyOrUnit,
            facultyId: snapshot.facultyId ?? null,
            facultyName: snapshot.facultyName ?? null,
            branchId: snapshot.branchId ?? null,
            branchName: snapshot.branchName ?? null,
            personnelCategory: snapshot.personnelCategory ?? null,
          },
        };
      }),
    };
    return migrateMockDb(upgraded);
  }
  if (input["schema"] === 5) {
    const compatible = structuredClone(input) as MockDbV5;
    assertArray(compatible.users, "users");
    assertArray(compatible.submissions, "submissions");
    const existingProfiles = compatible.employeeProfiles ?? [];
    assertArray(existingProfiles, "employeeProfiles");
    existingProfiles.forEach((profile, index) => {
      assert(isRecord(profile), `ฐานข้อมูลไม่ถูกต้อง: employeeProfiles[${index}]`);
      assertString(profile["userId"], `employeeProfiles[${index}].userId`);
    });
    const existingProfileUsers = new Set(existingProfiles.map((profile) => profile.userId));
    const missingProfiles = buildSampleEmployeeProfiles(compatible.users).filter(
      (profile) => !existingProfileUsers.has(profile.userId),
    );
    const upgraded: MockDbV6 = {
      ...compatible,
      schema: 6 as const,
      employeeProfiles: [...existingProfiles, ...missingProfiles],
      submissions: compatible.submissions.map((submission) => ({
        ...submission,
        assessmentProfileSnapshot: submission.assessmentProfileSnapshot ?? null,
      })),
    };
    return migrateMockDb(upgraded);
  }
  if (input["schema"] === 4) {
    const compatible = structuredClone(input) as Record<string, unknown>;
    assertArray(compatible["periods"], "periods");
    compatible["periods"] = compatible["periods"].map((period, index) => {
      assert(isRecord(period), `ฐานข้อมูลไม่ถูกต้อง: periods[${index}] ต้องเป็นวัตถุ`);
      const { publishedAt: _publishedAt, publishedBy: _publishedBy, ...existing } = period;
      return { ...existing, publishedAt: null, publishedBy: null };
    });
    compatible["schema"] = 5;
    return migrateMockDb(compatible);
  }
  if (input["schema"] === 3) {
    const compatible = structuredClone(input) as Record<string, unknown>;
    if (!("archivedWorkloadEntries" in compatible)) compatible["archivedWorkloadEntries"] = [];
    if (!("archivedAttachments" in compatible)) compatible["archivedAttachments"] = [];
    if (!("knowledgeCategories" in compatible)) compatible["knowledgeCategories"] = [];
    if (!("knowledgeAttachments" in compatible)) compatible["knowledgeAttachments"] = [];
    assert(
      Array.isArray(compatible["knowledgeArticles"]),
      "ฐานข้อมูลไม่ถูกต้อง: knowledgeArticles ต้องเป็น Array",
    );

    const articles = compatible["knowledgeArticles"];

    compatible["knowledgeArticles"] = articles.map((article, index) => {
      assert(isRecord(article), `ฐานข้อมูลไม่ถูกต้อง: knowledgeArticles[${index}]`);

      return {
        ...article,
        coverImage: "coverImage" in article ? article["coverImage"] : null,
      };
    });
    return migrateMockDb({ ...compatible, schema: 4 });
  }
  if (input["schema"] === 2) {
    const compatible = structuredClone(input) as Record<string, unknown>;
    if (!("archivedWorkloadEntries" in compatible)) compatible["archivedWorkloadEntries"] = [];
    if (!("archivedAttachments" in compatible)) compatible["archivedAttachments"] = [];
    if (!("knowledgeCategories" in compatible)) compatible["knowledgeCategories"] = [];
    if (!("knowledgeArticles" in compatible)) compatible["knowledgeArticles"] = [];
    if (!("knowledgeAttachments" in compatible)) compatible["knowledgeAttachments"] = [];
    return migrateMockDb({ ...compatible, schema: 3 });
  }
  assert(input["schema"] === 1, "ไม่รองรับ schema ของฐานข้อมูล จึงไม่เขียนทับข้อมูลเดิม");
  assertV1(input);

  const v1 = input;
  const submissions = structuredClone(v1.submissions);
  const submissionById = new Map(submissions.map((submission) => [submission.id, submission]));
  const users: User[] = v1.users.map((user) => ({
    ...structuredClone(user),
    role: user.role === "reviewer" ? "admin" : user.role,
  }));
  const workloadEntries: WorkloadEntry[] = v1.entries.map((entry) => ({
    id: entry.id,
    submissionId: entry.submissionId,
    nodeId: entry.nodeId,
    values: structuredClone(entry.values),
    participationFacts:
      entry.scoreInput.contributorRole === null
        ? {}
        : { [PARTICIPATION_ROLE_FACT_ID]: entry.scoreInput.contributorRole },
    note: entry.note,
    attachments: structuredClone(entry.attachments),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  }));
  const legacyAssessmentSnapshots: LegacyAssessmentSnapshot[] = v1.entries.map((entry) => {
    const submission = submissionById.get(entry.submissionId);
    assert(submission, `ไม่พบ submission ของ entry ${entry.id}`);
    return {
      id: `legacy-snapshot-${entry.id}`,
      submissionId: submission.id,
      workloadEntryId: entry.id,
      nodeId: entry.nodeId,
      sourceSchema: 1,
      scoreInput: structuredClone(entry.scoreInput),
      proposedScore: entry.proposedScore,
      review: structuredClone(entry.review),
    };
  });
  const legacyEntryStates = v1.entries.map((entry) => ({
    workloadEntryId: entry.id,
    scoreInput: structuredClone(entry.scoreInput),
    proposedScore: entry.proposedScore,
    review: structuredClone(entry.review),
  }));
  const assessments = v1.entries.flatMap((entry) => {
    const submission = submissionById.get(entry.submissionId);
    assert(submission, `ไม่พบ submission ของ entry ${entry.id}`);
    const assessment = assessmentFromLegacy(entry, submission);
    return assessment ? [assessment] : [];
  });

  const migrated: MockDbV2 = {
    schema: 2,
    users,
    periods: v1.periods.map((period) => ({
      ...structuredClone(period),
      publishedAt: null,
      publishedBy: null,
    })),
    versions: structuredClone(v1.versions),
    nodes: structuredClone(v1.nodes),
    submissions,
    workloadEntries,
    archivedWorkloadEntries: [],
    archivedAttachments: [],
    assessments,
    evidenceAssessments: [],
    legacyAssessmentSnapshots,
    legacyEntryStates,
    reviewEvents: structuredClone(v1.reviewEvents),
    auditEvents: structuredClone(v1.auditEvents),
  };
  return migrateMockDb(migrated);
}

function buildSampleEmployeeProfiles(users: User[]): EmployeeProfile[] {
  const facultiesById = new Map(SAMPLE_FACULTIES.map((item) => [item.id, item]));
  const branchesById = new Map(SAMPLE_BRANCHES.map((item) => [item.id, item]));
  return users
    .filter((user) => user.role === "personnel")
    .map((user, index) => {
      const sampleId = String(index + 1).padStart(2, "0");
      const mapped = resolveOrgMapping(user.id, facultiesById, branchesById);
      const seedOrg = SEED_PROFILE_ORG_MAP[user.id];
      return {
        userId: user.id,
        employeeId: `EMP-SAMPLE-${sampleId}`,
        fullName: `บุคลากรตัวอย่าง ${sampleId}`,
        position: "อาจารย์ (ข้อมูลจำลอง)",
        facultyOrUnit: `หน่วยงานตัวอย่าง ${sampleId}`,
        facultyId: mapped.facultyId,
        facultyName: mapped.facultyName,
        branchId: mapped.branchId,
        branchName: mapped.branchName,
        personnelCategory: mapped.personnelCategory,
        employmentType: seedOrg?.employmentType ?? "สายวิชาการ (ข้อมูลจำลอง)",
        startDate: "2020-01-01",
        employmentStatus: "ปฏิบัติงาน (ข้อมูลจำลอง)",
        email: `employee-${sampleId}@example.test`,
      };
    });
}

function assertIds(items: Array<{ id: string }>, field: string): void {
  const ids = new Set<string>();
  for (const item of items) {
    assert(!ids.has(item.id), `ฐานข้อมูลไม่ถูกต้อง: พบ ID ซ้ำใน ${field}`);
    ids.add(item.id);
  }
}

function assertJsonValue(
  value: unknown,
  field: string,
  ancestors: Set<object> = new Set(),
  depth = 0,
): void {
  assert(depth <= 100, `ฐานข้อมูลไม่ถูกต้อง: ${field} ซ้อนลึกเกินไป`);
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return;
  }
  assert(typeof value === "object", `ฐานข้อมูลไม่ถูกต้อง: ${field} ไม่ใช่ JSON`);
  const object = value as object;
  assert(!ancestors.has(object), `ฐานข้อมูลไม่ถูกต้อง: ${field} มีวงจรอ้างอิง`);
  ancestors.add(object);
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertJsonValue(item, `${field}[${index}]`, ancestors, depth + 1),
    );
  } else {
    assert(isRecord(value), `ฐานข้อมูลไม่ถูกต้อง: ${field} ต้องเป็นวัตถุ JSON`);
    for (const [key, item] of Object.entries(value))
      assertJsonValue(item, `${field}.${key}`, ancestors, depth + 1);
  }
  ancestors.delete(object);
}

function assertRichTextDocument(value: unknown, field: string): void {
  assert(isKnowledgeRichTextDocument(value), `ฐานข้อมูลไม่ถูกต้อง: ${field} ไม่ใช่ rich-text JSON ที่ถูกต้อง`);
  assertJsonValue(value, field);
}

export function validateMockDb(value: unknown): asserts value is MockDb {
  assert(isRecord(value) && value["schema"] === 9, "ฐานข้อมูล V9 ไม่ถูกต้อง");
  for (const field of [
    "users",
    "faculties",
    "branches",
    "employeeProfiles",
    "hrAssignments",
    "periods",
    "periodRosters",
    "versions",
    "nodes",
    "submissions",
    "workloadEntries",
    "archivedWorkloadEntries",
    "archivedAttachments",
    "assessments",
    "evidenceAssessments",
    "legacyAssessmentSnapshots",
    "legacyEntryStates",
    "reviewEvents",
    "auditEvents",
    "knowledgeCategories",
    "knowledgeArticles",
    "knowledgeAttachments",
  ]) {
    assertArray(value[field], field);
  }
  for (const field of ["knowledgeCategories", "knowledgeArticles", "knowledgeAttachments"]) {
    (value[field] as unknown[]).forEach((item, index) =>
      assert(isRecord(item), `ฐานข้อมูลไม่ถูกต้อง: ${field}[${index}]`),
    );
  }

  const db = value as unknown as MockDb;
  db.periods.forEach((period, index) => {
    assert(isRecord(period), `ฐานข้อมูลไม่ถูกต้อง: periods[${index}]`);
    assertNullableString(period.publishedAt, `periods[${index}].publishedAt`);
    assertNullableString(period.publishedBy, `periods[${index}].publishedBy`);
    assert(
      period.publishedAt === null ||
        (typeof period.publishedAt === "string" && !Number.isNaN(Date.parse(period.publishedAt))),
      `ฐานข้อมูลไม่ถูกต้อง: periods[${index}].publishedAt`,
    );
    assert(
      period.publishedBy === null ||
        (typeof period.publishedBy === "string" && period.publishedBy.trim().length > 0),
      `ฐานข้อมูลไม่ถูกต้อง: periods[${index}].publishedBy`,
    );
    assert(
      (period.publishedAt === null) === (period.publishedBy === null),
      `ฐานข้อมูลไม่ถูกต้อง: periods[${index}] publication metadata must be paired`,
    );
    assertArray(
      period.eligiblePersonnelCategories,
      `periods[${index}].eligiblePersonnelCategories`,
    );
    assert(
      period.eligiblePersonnelCategories.length > 0,
      `periods[${index}].eligiblePersonnelCategories ต้องมีอย่างน้อย 1 ประเภท`,
    );
    const seenCategories = new Set<string>();
    for (const category of period.eligiblePersonnelCategories) {
      assert(
        category === "academic" || category === "support",
        `periods[${index}].eligiblePersonnelCategories ไม่ถูกต้อง`,
      );
      assert(!seenCategories.has(category), `periods[${index}].eligiblePersonnelCategories ซ้ำกัน`);
      seenCategories.add(category);
    }
  });
  assertIds(db.users, "users");
  assertIds(db.faculties, "faculties");
  assertIds(db.branches, "branches");
  assertIds(db.hrAssignments, "hrAssignments");
  assertIds(
    db.employeeProfiles.map((profile) => ({ id: profile.employeeId })),
    "employeeProfiles",
  );
  assertIds(db.periods, "periods");
  assertIds(db.periodRosters, "periodRosters");
  assertIds(db.versions, "versions");
  assertIds(db.nodes, "nodes");
  assertIds(db.submissions, "submissions");
  assertIds(db.workloadEntries, "workloadEntries");
  assertIds(db.archivedWorkloadEntries, "archivedWorkloadEntries");
  assertIds(db.assessments, "assessments");
  assertIds(db.evidenceAssessments, "evidenceAssessments");
  assertIds(db.legacyAssessmentSnapshots, "legacyAssessmentSnapshots");
  assertIds(db.reviewEvents, "reviewEvents");
  assertIds(db.auditEvents, "auditEvents");
  assertIds(db.knowledgeCategories, "knowledgeCategories");
  assertIds(db.knowledgeArticles, "knowledgeArticles");
  assertIds(db.knowledgeAttachments, "knowledgeAttachments");

  const submissions = new Map(db.submissions.map((item) => [item.id, item]));
  const usersById = new Map(db.users.map((user) => [user.id, user]));
  const facultiesById = new Map<Id, Faculty>();
  const facultyCodes = new Set<string>();
  for (const faculty of db.faculties) {
    assert(isRecord(faculty), "ฐานข้อมูลไม่ถูกต้อง: faculties");
    assertString(faculty.id, "faculties.id");
    assertString(faculty.code, `faculties.${faculty.id}.code`);
    assertString(faculty.name, `faculties.${faculty.id}.name`);
    assert(faculty.code.trim().length > 0, `รหัสคณะว่าง: ${faculty.id}`);
    assert(faculty.name.trim().length > 0, `ชื่อคณะว่าง: ${faculty.id}`);
    assert(!facultyCodes.has(faculty.code), `พบรหัสคณะซ้ำ: ${faculty.code}`);
    facultyCodes.add(faculty.code);
    facultiesById.set(faculty.id, faculty);
  }
  const branchesById = new Map<Id, Branch>();
  const branchCodes = new Set<string>();
  for (const branch of db.branches) {
    assert(isRecord(branch), "ฐานข้อมูลไม่ถูกต้อง: branches");
    assertString(branch.id, "branches.id");
    assertString(branch.facultyId, `branches.${branch.id}.facultyId`);
    assertString(branch.code, `branches.${branch.id}.code`);
    assertString(branch.name, `branches.${branch.id}.name`);
    assert(branch.code.trim().length > 0, `รหัสสาขาว่าง: ${branch.id}`);
    assert(branch.name.trim().length > 0, `ชื่อสาขาว่าง: ${branch.id}`);
    assert(!branchCodes.has(branch.code), `พบรหัสสาขาซ้ำ: ${branch.code}`);
    branchCodes.add(branch.code);
    assert(facultiesById.has(branch.facultyId), `ไม่พบคณะของสาขา: ${branch.id}`);
    branchesById.set(branch.id, branch);
  }

  const profileUserIds = new Set<Id>();
  for (const profile of db.employeeProfiles) {
    assert(isRecord(profile), `ฐานข้อมูลไม่ถูกต้อง: employeeProfiles`);
    const user = usersById.get(profile.userId);
    assert(user?.role === "personnel", `employee profile ไม่ถูกต้อง: ${profile.userId}`);
    assert(
      profile.employeeId !== profile.userId,
      `employee ID ต้องแยกจาก user ID: ${profile.userId}`,
    );
    assert(!profileUserIds.has(profile.userId), `พบ employee profile ซ้ำ: ${profile.userId}`);
    profileUserIds.add(profile.userId);
    for (const field of [
      "employeeId",
      "fullName",
      "position",
      "facultyOrUnit",
      "employmentType",
      "startDate",
      "employmentStatus",
      "email",
    ] as const) {
      assertString(profile[field], `employeeProfiles.${field}`);
    }
    assertNullableString(profile.facultyId, `employeeProfiles.${profile.userId}.facultyId`);
    assertNullableString(profile.facultyName, `employeeProfiles.${profile.userId}.facultyName`);
    assertNullableString(profile.branchId, `employeeProfiles.${profile.userId}.branchId`);
    assertNullableString(profile.branchName, `employeeProfiles.${profile.userId}.branchName`);
    assert(
      profile.personnelCategory === "academic" || profile.personnelCategory === "support",
      `personnelCategory ไม่ถูกต้อง: ${profile.userId}`,
    );
    if (profile.facultyId !== null) {
      assert(
        facultiesById.has(profile.facultyId),
        `ไม่พบคณะของ employee profile: ${profile.userId}`,
      );
      assert(
        typeof profile.facultyName === "string" && profile.facultyName.trim().length > 0,
        `facultyName ไม่ถูกต้อง: ${profile.userId}`,
      );
    }
    if (profile.branchId !== null) {
      const branch = branchesById.get(profile.branchId);
      assert(branch, `ไม่พบสาขาของ employee profile: ${profile.userId}`);
      assert(
        profile.facultyId !== null && branch.facultyId === profile.facultyId,
        `branchId ไม่ตรงกับ facultyId ของ employee profile: ${profile.userId}`,
      );
      assert(
        typeof profile.branchName === "string" && profile.branchName.trim().length > 0,
        `branchName ไม่ถูกต้อง: ${profile.userId}`,
      );
    }
  }
  const activeHrAssignments = new Set<string>();
  for (const assignment of db.hrAssignments) {
    assert(isRecord(assignment), "ฐานข้อมูลไม่ถูกต้อง: hrAssignments");
    assertString(assignment.id, "hrAssignments.id");
    assertString(assignment.userId, `hrAssignments.${assignment.id}.userId`);
    assertString(assignment.facultyId, `hrAssignments.${assignment.id}.facultyId`);
    assertString(assignment.assignedBy, `hrAssignments.${assignment.id}.assignedBy`);
    assertString(assignment.assignedAt, `hrAssignments.${assignment.id}.assignedAt`);
    assert(usersById.has(assignment.userId), `ไม่พบผู้ใช้ของสิทธิ์ HR: ${assignment.id}`);
    assert(facultiesById.has(assignment.facultyId), `ไม่พบคณะของสิทธิ์ HR: ${assignment.id}`);
    assert(usersById.has(assignment.assignedBy), `ไม่พบผู้มอบสิทธิ์ HR: ${assignment.id}`);
    assert(
      assignment.status === "active" || assignment.status === "revoked",
      `สถานะสิทธิ์ HR ไม่ถูกต้อง: ${assignment.id}`,
    );
    if (assignment.status === "active") {
      assert(
        assignment.revokedBy === null && assignment.revokedAt === null,
        `สิทธิ์ HR ที่ใช้งานอยู่ต้องไม่มีข้อมูลยกเลิก: ${assignment.id}`,
      );
      const key = `${assignment.userId}:${assignment.facultyId}`;
      assert(!activeHrAssignments.has(key), `พบสิทธิ์ HR ซ้ำในคณะเดียวกัน: ${key}`);
      activeHrAssignments.add(key);
    } else {
      assertString(assignment.revokedBy, `hrAssignments.${assignment.id}.revokedBy`);
      assertString(assignment.revokedAt, `hrAssignments.${assignment.id}.revokedAt`);
      assert(usersById.has(assignment.revokedBy), `ไม่พบผู้ยกเลิกสิทธิ์ HR: ${assignment.id}`);
    }
  }

  const periodsById = new Map(db.periods.map((period) => [period.id, period]));
  const rosterPeriodIds = new Set<Id>();
  for (const roster of db.periodRosters) {
    assert(isRecord(roster), "ฐานข้อมูลไม่ถูกต้อง: periodRosters");
    assertString(roster.id, "periodRosters.id");
    assertString(roster.periodId, `periodRosters.${roster.id}.periodId`);
    assert(periodsById.has(roster.periodId), `ไม่พบรอบการประเมินของ roster: ${roster.id}`);
    assert(!rosterPeriodIds.has(roster.periodId), `พบ roster ซ้ำในรอบ: ${roster.periodId}`);
    rosterPeriodIds.add(roster.periodId);
    assertString(roster.generatedAt, `periodRosters.${roster.id}.generatedAt`);
    assertString(roster.generatedBy, `periodRosters.${roster.id}.generatedBy`);
    assert(usersById.has(roster.generatedBy), `ไม่พบผู้สร้าง roster: ${roster.id}`);
    assert(
      roster.status === "draft" || roster.status === "confirmed",
      `สถานะ roster ไม่ถูกต้อง: ${roster.id}`,
    );
    if (roster.status === "draft") {
      assert(
        roster.confirmedAt === null && roster.confirmedBy === null,
        `draft roster ต้องไม่มีข้อมูลยืนยัน: ${roster.id}`,
      );
    } else {
      assertString(roster.confirmedAt, `periodRosters.${roster.id}.confirmedAt`);
      assert(roster.confirmedAt.trim().length > 0, `confirmedAt ว่าง: ${roster.id}`);
      assertString(roster.confirmedBy, `periodRosters.${roster.id}.confirmedBy`);
      assert(usersById.has(roster.confirmedBy), `ไม่พบผู้ยืนยัน roster: ${roster.id}`);
    }
    assertArray(roster.entries, `periodRosters.${roster.id}.entries`);
    const rosterUsers = new Set<Id>();
    for (const entry of roster.entries) {
      assert(isRecord(entry), `ฐานข้อมูลไม่ถูกต้อง: periodRosters.${roster.id}.entries`);
      assertString(entry.userId, `periodRosters.${roster.id}.entries.userId`);
      assert(usersById.has(entry.userId), `ไม่พบผู้ใช้ใน roster: ${entry.userId}`);
      assert(!rosterUsers.has(entry.userId), `พบผู้ใช้ซ้ำใน roster: ${entry.userId}`);
      rosterUsers.add(entry.userId);
      assertString(entry.employeeId, `periodRosters.${roster.id}.entries.employeeId`);
      assertString(entry.fullName, `periodRosters.${roster.id}.entries.fullName`);
      assertString(entry.adjustmentReason, `periodRosters.${roster.id}.entries.adjustmentReason`);
      assertNullableString(entry.facultyId, `periodRosters.${roster.id}.entries.facultyId`);
      assertNullableString(entry.facultyName, `periodRosters.${roster.id}.entries.facultyName`);
      assertNullableString(entry.branchId, `periodRosters.${roster.id}.entries.branchId`);
      assertNullableString(entry.branchName, `periodRosters.${roster.id}.entries.branchName`);
      assert(
        entry.personnelCategory === "academic" || entry.personnelCategory === "support",
        `personnelCategory ใน roster ไม่ถูกต้อง: ${entry.userId}`,
      );
      assert(typeof entry.included === "boolean", `included ใน roster ไม่ถูกต้อง: ${entry.userId}`);
      assert(
        entry.source === "auto" || entry.source === "manual",
        `source ใน roster ไม่ถูกต้อง: ${entry.userId}`,
      );
      assertNullableString(entry.adjustedBy, `periodRosters.${roster.id}.entries.adjustedBy`);
      assertNullableString(entry.adjustedAt, `periodRosters.${roster.id}.entries.adjustedAt`);
      assert(
        (entry.adjustedBy === null) === (entry.adjustedAt === null),
        `ข้อมูลการปรับ roster ต้องคู่กัน: ${entry.userId}`,
      );
      if (entry.adjustedBy !== null) {
        assert(usersById.has(entry.adjustedBy), `ไม่พบผู้ปรับ roster: ${entry.adjustedBy}`);
      }
      if (entry.facultyId !== null) {
        assert(facultiesById.has(entry.facultyId), `ไม่พบคณะใน roster: ${entry.userId}`);
        assert(
          typeof entry.facultyName === "string" && entry.facultyName.trim().length > 0,
          `facultyName ใน roster ไม่ถูกต้อง: ${entry.userId}`,
        );
      }
      if (entry.branchId !== null) {
        const branch = branchesById.get(entry.branchId);
        assert(branch, `ไม่พบสาขาใน roster: ${entry.userId}`);
        assert(
          entry.facultyId !== null && branch.facultyId === entry.facultyId,
          `branchId ใน roster ไม่ตรงกับ facultyId: ${entry.userId}`,
        );
        assert(
          typeof entry.branchName === "string" && entry.branchName.trim().length > 0,
          `branchName ใน roster ไม่ถูกต้อง: ${entry.userId}`,
        );
      }
    }
  }

  for (const submission of db.submissions) {
    const snapshot = submission.assessmentProfileSnapshot;
    assert(
      "assessmentProfileSnapshot" in submission &&
        (snapshot === null ||
          (isRecord(snapshot) &&
            typeof snapshot["position"] === "string" &&
            typeof snapshot["facultyOrUnit"] === "string" &&
            (snapshot["facultyId"] === null || typeof snapshot["facultyId"] === "string") &&
            (snapshot["facultyName"] === null || typeof snapshot["facultyName"] === "string") &&
            (snapshot["branchId"] === null || typeof snapshot["branchId"] === "string") &&
            (snapshot["branchName"] === null || typeof snapshot["branchName"] === "string") &&
            (snapshot["personnelCategory"] === null ||
              snapshot["personnelCategory"] === "academic" ||
              snapshot["personnelCategory"] === "support"))),
      `assessment profile snapshot ไม่ถูกต้อง: ${submission.id}`,
    );
  }
  const nodes = new Map(db.nodes.map((item) => [item.id, item]));
  const allWorkloadEntries = [...db.workloadEntries, ...db.archivedWorkloadEntries];
  const workloadEntryIds = new Set<Id>();
  for (const entry of allWorkloadEntries) {
    assert(!workloadEntryIds.has(entry.id), `พบ workload entry ID ซ้ำ: ${entry.id}`);
    workloadEntryIds.add(entry.id);
  }
  const workloadEntries = new Map(allWorkloadEntries.map((item) => [item.id, item]));
  const assessments = new Map(db.assessments.map((item) => [item.id, item]));
  const attachments = new Map<Id, Id>();
  for (const entry of allWorkloadEntries) {
    assert(submissions.has(entry.submissionId), `ไม่พบ submission ของ workload entry ${entry.id}`);
    assert(nodes.has(entry.nodeId), `ไม่พบ criterion ของ workload entry ${entry.id}`);
    for (const attachment of entry.attachments) {
      assert(!attachments.has(attachment.id), `พบ attachment ID ซ้ำ: ${attachment.id}`);
      attachments.set(attachment.id, entry.id);
    }
  }
  for (const historical of db.archivedAttachments) {
    const entry = workloadEntries.get(historical.workloadEntryId);
    assert(entry, `ไม่พบ workload entry ของ historical attachment ${historical.attachment.id}`);
    assert(
      entry.submissionId === historical.submissionId,
      `historical attachment ${historical.attachment.id} อ้าง submission ไม่ตรงกับ workload entry`,
    );
    assert(
      !attachments.has(historical.attachment.id),
      `พบ attachment ID ซ้ำ: ${historical.attachment.id}`,
    );
    attachments.set(historical.attachment.id, historical.workloadEntryId);
  }

  const assessmentCycles = new Set<string>();
  for (const assessment of db.assessments) {
    assert(
      submissions.has(assessment.submissionId),
      `ไม่พบ submission ของ assessment ${assessment.id}`,
    );
    const entry = workloadEntries.get(assessment.workloadEntryId);
    assert(entry, `ไม่พบ workload entry ของ assessment ${assessment.id}`);
    assert(
      entry.submissionId === assessment.submissionId,
      `assessment ${assessment.id} อ้าง submission ไม่ตรงกับ workload entry`,
    );
    assert(
      Number.isInteger(assessment.cycle) && assessment.cycle > 0,
      `assessment cycle ไม่ถูกต้อง: ${assessment.id}`,
    );
    const cycleKey = `${assessment.workloadEntryId}:${assessment.cycle}`;
    assert(!assessmentCycles.has(cycleKey), `พบ assessment cycle ซ้ำ: ${cycleKey}`);
    assessmentCycles.add(cycleKey);
    if (assessment.supersedesAssessmentId !== null) {
      const previous = assessments.get(assessment.supersedesAssessmentId);
      assert(previous, `ไม่พบ assessment ก่อนหน้าของ ${assessment.id}`);
      assert(
        previous.workloadEntryId === assessment.workloadEntryId &&
          previous.submissionId === assessment.submissionId &&
          previous.cycle < assessment.cycle,
        `ความสัมพันธ์ assessment history ไม่ถูกต้อง: ${assessment.id}`,
      );
    }
  }

  const evidenceCycles = new Set<string>();
  for (const assessment of db.evidenceAssessments) {
    assert(
      submissions.has(assessment.submissionId),
      `ไม่พบ submission ของ evidence assessment ${assessment.id}`,
    );
    const entry = workloadEntries.get(assessment.workloadEntryId);
    assert(entry, `ไม่พบ workload entry ของ evidence assessment ${assessment.id}`);
    assert(
      entry.submissionId === assessment.submissionId,
      `evidence assessment ${assessment.id} อ้าง submission ไม่ตรงกับ workload entry`,
    );
    assert(
      attachments.get(assessment.attachmentId) === assessment.workloadEntryId,
      `evidence assessment ${assessment.id} อ้าง workload entry ไม่ตรงกับ attachment`,
    );
    assert(
      Number.isInteger(assessment.cycle) && assessment.cycle > 0,
      `evidence assessment cycle ไม่ถูกต้อง: ${assessment.id}`,
    );
    const cycleKey = `${assessment.attachmentId}:${assessment.cycle}`;
    assert(!evidenceCycles.has(cycleKey), `พบ evidence assessment cycle ซ้ำ: ${cycleKey}`);
    evidenceCycles.add(cycleKey);
  }

  const snapshotEntryIds = new Set<Id>();
  for (const snapshot of db.legacyAssessmentSnapshots) {
    assert(
      submissions.has(snapshot.submissionId),
      `ไม่พบ submission ของ legacy snapshot ${snapshot.id}`,
    );
    const entry = workloadEntries.get(snapshot.workloadEntryId);
    assert(entry, `ไม่พบ entry ของ legacy snapshot ${snapshot.id}`);
    assert(
      entry.submissionId === snapshot.submissionId && entry.nodeId === snapshot.nodeId,
      `legacy snapshot ${snapshot.id} ไม่ตรงกับ workload entry`,
    );
    assert(
      !snapshotEntryIds.has(snapshot.workloadEntryId),
      `พบ legacy snapshot ซ้ำ: ${snapshot.workloadEntryId}`,
    );
    snapshotEntryIds.add(snapshot.workloadEntryId);
    assertScoreInput(snapshot.scoreInput, `legacyAssessmentSnapshots.${snapshot.id}.scoreInput`);
    assertNumber(snapshot.proposedScore, `legacyAssessmentSnapshots.${snapshot.id}.proposedScore`);
    assertReview(snapshot.review, `legacyAssessmentSnapshots.${snapshot.id}.review`);
  }
  const stateEntryIds = new Set<Id>();
  for (const state of db.legacyEntryStates) {
    assert(
      workloadEntryIds.has(state.workloadEntryId),
      `ไม่พบ entry ของ legacy state ${state.workloadEntryId}`,
    );
    assert(
      !stateEntryIds.has(state.workloadEntryId),
      `พบ legacy state ซ้ำ: ${state.workloadEntryId}`,
    );
    stateEntryIds.add(state.workloadEntryId);
    assertScoreInput(state.scoreInput, `legacyEntryStates.${state.workloadEntryId}.scoreInput`);
    assertNumber(state.proposedScore, `legacyEntryStates.${state.workloadEntryId}.proposedScore`);
    assertReview(state.review, `legacyEntryStates.${state.workloadEntryId}.review`);
  }

  const users = new Set(db.users.map((user) => user.id));
  const categories = new Map(db.knowledgeCategories.map((category) => [category.id, category]));
  const articles = new Map(db.knowledgeArticles.map((article) => [article.id, article]));
  const knowledgeAttachments = new Map(
    db.knowledgeAttachments.map((attachment) => [attachment.id, attachment]),
  );
  const coverBlobKeys = new Set<string>();
  for (const category of db.knowledgeCategories) {
    assertString(category.id, "knowledgeCategories.id");
    assertString(category.name, `knowledgeCategories.${category.id}.name`);
    assert(category.name.trim().length > 0, `หมวดหมู่ ${category.id} ไม่มีชื่อ`);
    assertString(category.description, `knowledgeCategories.${category.id}.description`);
    assertNumber(category.sortOrder, `knowledgeCategories.${category.id}.sortOrder`);
    assert(
      Number.isInteger(category.sortOrder) && category.sortOrder >= 0,
      `ลำดับหมวดหมู่ไม่ถูกต้อง: ${category.id}`,
    );
    assertString(category.createdAt, `knowledgeCategories.${category.id}.createdAt`);
    assertString(category.updatedAt, `knowledgeCategories.${category.id}.updatedAt`);
    assertString(category.createdBy, `knowledgeCategories.${category.id}.createdBy`);
    assertString(category.updatedBy, `knowledgeCategories.${category.id}.updatedBy`);
    assert(
      users.has(category.createdBy) && users.has(category.updatedBy),
      `ผู้สร้างหมวดหมู่ไม่พบ: ${category.id}`,
    );
  }
  const articleTypes: KnowledgeArticleType[] = ["news", "guide", "criteria", "document"];
  for (const article of db.knowledgeArticles) {
    assertString(article.id, "knowledgeArticles.id");
    assertString(article.title, `knowledgeArticles.${article.id}.title`);
    assert(article.title.trim().length > 0, `บทความ ${article.id} ไม่มีชื่อ`);
    assert(articleTypes.includes(article.type), `ประเภทบทความไม่ถูกต้อง: ${article.id}`);
    assert(categories.has(article.categoryId), `ไม่พบหมวดหมู่ของบทความ ${article.id}`);
    assertRichTextDocument(
      article.richTextContent,
      `knowledgeArticles.${article.id}.richTextContent`,
    );
    assert(
      article.status === "draft" || article.status === "published",
      `สถานะบทความไม่ถูกต้อง: ${article.id}`,
    );
    if (article.status === "published")
      assert(
        typeof article.publishedAt === "string",
        `บทความที่เผยแพร่ไม่มี publishedAt: ${article.id}`,
      );
    assert(typeof article.isFeatured === "boolean", `สถานะ featured ไม่ถูกต้อง: ${article.id}`);
    assertArray(article.attachmentIds, `knowledgeArticles.${article.id}.attachmentIds`);
    article.attachmentIds.forEach((id, index) =>
      assertString(id, `knowledgeArticles.${article.id}.attachmentIds[${index}]`),
    );
    assertIds(
      article.attachmentIds.map((id) => ({ id })),
      `knowledgeArticles.${article.id}.attachmentIds`,
    );
    assertNullableString(article.publishedAt, `knowledgeArticles.${article.id}.publishedAt`);
    assertNullableString(article.archivedAt, `knowledgeArticles.${article.id}.archivedAt`);
    assertString(article.createdAt, `knowledgeArticles.${article.id}.createdAt`);
    assertString(article.updatedAt, `knowledgeArticles.${article.id}.updatedAt`);
    assertString(article.createdBy, `knowledgeArticles.${article.id}.createdBy`);
    assertString(article.updatedBy, `knowledgeArticles.${article.id}.updatedBy`);
    assert(
      users.has(article.createdBy) && users.has(article.updatedBy),
      `ผู้สร้างบทความไม่พบ: ${article.id}`,
    );
    assert(
      article.coverImage === null || isRecord(article.coverImage),
      `ฐานข้อมูลไม่ถูกต้อง: knowledgeArticles.${article.id}.coverImage`,
    );
    if (article.coverImage !== null) {
      const cover = article.coverImage;
      assertString(cover.blobKey, `knowledgeArticles.${article.id}.coverImage.blobKey`);
      assert(
        cover.blobKey.startsWith(KNOWLEDGE_COVER_BLOB_PREFIX),
        `cover blob key ต้องขึ้นต้นด้วย ${KNOWLEDGE_COVER_BLOB_PREFIX}: ${article.id}`,
      );
      assert(!coverBlobKeys.has(cover.blobKey), `พบ cover blob key ซ้ำ: ${cover.blobKey}`);
      coverBlobKeys.add(cover.blobKey);
      assertString(cover.fileName, `knowledgeArticles.${article.id}.coverImage.fileName`);
      assert(cover.fileName.trim().length > 0, `ภาพปก ${article.id} ไม่มีชื่อไฟล์`);
      assertString(cover.mimeType, `knowledgeArticles.${article.id}.coverImage.mimeType`);
      assert(
        (KNOWLEDGE_COVER_MIME_TYPES as readonly string[]).includes(cover.mimeType),
        `ชนิดไฟล์ภาพปกไม่ถูกต้อง: ${article.id}`,
      );
      assertNumber(cover.size, `knowledgeArticles.${article.id}.coverImage.size`);
      assert(
        cover.size > 0 && cover.size <= KNOWLEDGE_COVER_MAX_BYTES,
        `ขนาดภาพปกไม่ถูกต้อง: ${article.id}`,
      );
      assertString(cover.uploadedAt, `knowledgeArticles.${article.id}.coverImage.uploadedAt`);
      assertString(cover.uploadedBy, `knowledgeArticles.${article.id}.coverImage.uploadedBy`);
      assert(users.has(cover.uploadedBy), `ไม่พบผู้อัปโหลดภาพปก ${article.id}`);
    }
    for (const attachmentId of article.attachmentIds) {
      const attachment = knowledgeAttachments.get(attachmentId);
      assert(attachment, `ไม่พบไฟล์แนบ ${attachmentId} ของบทความ ${article.id}`);
      assert(attachment.articleId === article.id, `ไฟล์แนบ ${attachmentId} อ้างบทความไม่ตรงกัน`);
    }
  }
  for (const attachment of db.knowledgeAttachments) {
    assertString(attachment.id, "knowledgeAttachments.id");
    const article = articles.get(attachment.articleId);
    assert(article, `ไม่พบบทความของไฟล์แนบ ${attachment.id}`);
    assert(
      article.attachmentIds.includes(attachment.id),
      `ไฟล์แนบ ${attachment.id} ไม่มีความสัมพันธ์กับบทความ`,
    );
    assertString(attachment.fileName, `knowledgeAttachments.${attachment.id}.fileName`);
    assert(attachment.fileName.trim().length > 0, `ไฟล์แนบ ${attachment.id} ไม่มีชื่อไฟล์`);
    assertString(attachment.mimeType, `knowledgeAttachments.${attachment.id}.mimeType`);
    assertNumber(attachment.size, `knowledgeAttachments.${attachment.id}.size`);
    assert(attachment.size >= 0, `ขนาดไฟล์แนบไม่ถูกต้อง: ${attachment.id}`);
    assertString(attachment.blobKey, `knowledgeAttachments.${attachment.id}.blobKey`);
    assert(attachment.blobKey.length > 0, `ไม่มี blob key ของไฟล์แนบ ${attachment.id}`);
    assertString(attachment.uploadedAt, `knowledgeAttachments.${attachment.id}.uploadedAt`);
    assertString(attachment.uploadedBy, `knowledgeAttachments.${attachment.id}.uploadedBy`);
    assert(users.has(attachment.uploadedBy), `ไม่พบผู้ส่งไฟล์แนบ ${attachment.id}`);
  }
}

function reviewFromAssessment(record: AssessmentRecord): EntryReview {
  return {
    decision: record.status,
    approvedScore: record.score,
    comment: record.reason,
    reviewerId: record.reviewerId,
    decidedAt: record.assessedAt,
  };
}

export function hydrateMockDb(db: MockDb): MockRuntimeDb {
  validateMockDb(db);
  const { workloadEntries, ...runtime } = structuredClone(db);
  const workloadFacts = Object.fromEntries(
    workloadEntries.map((entry) => [entry.id, entry.participationFacts]),
  );
  const stateByEntry = new Map(
    runtime.legacyEntryStates.map((state) => [state.workloadEntryId, state]),
  );
  const snapshotByEntry = new Map(
    runtime.legacyAssessmentSnapshots.map((snapshot) => [snapshot.workloadEntryId, snapshot]),
  );
  const latestAssessment = new Map<Id, AssessmentRecord>();
  for (const assessment of runtime.assessments) {
    const previous = latestAssessment.get(assessment.workloadEntryId);
    if (!previous || previous.cycle < assessment.cycle) {
      latestAssessment.set(assessment.workloadEntryId, assessment);
    }
  }
  return {
    ...runtime,
    workloadFacts,
    entries: workloadEntries.map((entry) => {
      const state = stateByEntry.get(entry.id);
      const snapshot = snapshotByEntry.get(entry.id);
      const assessment = latestAssessment.get(entry.id);
      return {
        id: entry.id,
        submissionId: entry.submissionId,
        nodeId: entry.nodeId,
        values: entry.values,
        scoreInput: state?.scoreInput ?? snapshot?.scoreInput ?? emptyScoreInput(),
        proposedScore: state?.proposedScore ?? snapshot?.proposedScore ?? 0,
        note: entry.note,
        attachments: entry.attachments,
        review:
          state?.review ??
          (snapshot
            ? snapshot.review
            : assessment
              ? reviewFromAssessment(assessment)
              : pendingReview()),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      };
    }),
  };
}

function reviewMatchesAssessment(review: EntryReview, assessment: AssessmentRecord): boolean {
  return (
    review.decision === assessment.status &&
    review.approvedScore === assessment.score &&
    review.comment === assessment.reason &&
    review.reviewerId === assessment.reviewerId &&
    review.decidedAt === assessment.assessedAt
  );
}

function isResubmissionReset(review: EntryReview, previous: AssessmentRecord): boolean {
  return (
    review.decision === "pending" &&
    previous.status === "revision" &&
    review.approvedScore === previous.score &&
    review.comment === previous.reason &&
    review.reviewerId === previous.reviewerId &&
    review.decidedAt === previous.assessedAt
  );
}

export function persistMockDb(
  runtime: MockRuntimeDb,
  previous: MockDb,
  createId: () => Id,
): MockDb {
  const workloadEntries: WorkloadEntry[] = runtime.entries.map((entry) => {
    const previousEntry = previous.workloadEntries.find((item) => item.id === entry.id);
    return {
      id: entry.id,
      submissionId: entry.submissionId,
      nodeId: entry.nodeId,
      values: structuredClone(entry.values),
      participationFacts: structuredClone(
        runtime.workloadFacts[entry.id] ?? previousEntry?.participationFacts ?? {},
      ),
      note: entry.note,
      attachments: structuredClone(entry.attachments),
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
  });

  const assessments = structuredClone(runtime.assessments);
  for (const entry of runtime.entries) {
    const previousAssessment = assessments
      .filter((item) => item.workloadEntryId === entry.id)
      .sort((a, b) => b.cycle - a.cycle)[0];
    if (previousAssessment && reviewMatchesAssessment(entry.review, previousAssessment)) continue;
    if (previousAssessment && isResubmissionReset(entry.review, previousAssessment)) continue;
    if (!meaningfulReview(entry.review)) continue;
    const submission = runtime.submissions.find((item) => item.id === entry.submissionId);
    assert(submission, `ไม่พบ submission ของ entry ${entry.id}`);
    assessments.push({
      id: createId(),
      submissionId: submission.id,
      workloadEntryId: entry.id,
      cycle: (previousAssessment?.cycle ?? 0) + 1,
      score: entry.review.approvedScore,
      status: entry.review.decision,
      reviewerId: entry.review.reviewerId,
      assessedAt: entry.review.decidedAt,
      reason: entry.review.comment,
      rubricVersionId: submission.versionId,
      supersedesAssessmentId: previousAssessment?.id ?? null,
      origin: "admin",
    });
  }

  const persisted: MockDb = {
    schema: 9,
    users: structuredClone(runtime.users),
    faculties: structuredClone(runtime.faculties),
    branches: structuredClone(runtime.branches),
    employeeProfiles: structuredClone(runtime.employeeProfiles),
    hrAssignments: structuredClone(runtime.hrAssignments),
    periods: structuredClone(runtime.periods),
    periodRosters: structuredClone(runtime.periodRosters),
    versions: structuredClone(runtime.versions),
    nodes: structuredClone(runtime.nodes),
    submissions: structuredClone(runtime.submissions),
    workloadEntries,
    archivedWorkloadEntries: structuredClone(runtime.archivedWorkloadEntries),
    archivedAttachments: structuredClone(runtime.archivedAttachments),
    assessments,
    evidenceAssessments: structuredClone(runtime.evidenceAssessments),
    legacyAssessmentSnapshots: structuredClone(runtime.legacyAssessmentSnapshots),
    legacyEntryStates: [
      ...runtime.legacyEntryStates.filter((state) =>
        runtime.archivedWorkloadEntries.some((entry) => entry.id === state.workloadEntryId),
      ),
      ...runtime.entries.map((entry) => ({
        workloadEntryId: entry.id,
        scoreInput: structuredClone(entry.scoreInput),
        proposedScore: entry.proposedScore,
        review: structuredClone(entry.review),
      })),
    ],
    reviewEvents: structuredClone(runtime.reviewEvents),
    auditEvents: structuredClone(runtime.auditEvents),
    knowledgeCategories: structuredClone(runtime.knowledgeCategories),
    knowledgeArticles: structuredClone(runtime.knowledgeArticles),
    knowledgeAttachments: structuredClone(runtime.knowledgeAttachments),
  };
  validateMockDb(persisted);
  return persisted;
}

export function workloadDataFromEntry(
  entry: WorkEntry,
  participationFacts: WorkloadEntry["participationFacts"] = {},
): WorkloadEntry {
  return {
    id: entry.id,
    submissionId: entry.submissionId,
    nodeId: entry.nodeId,
    values: structuredClone(entry.values),
    participationFacts: structuredClone(participationFacts),
    note: entry.note,
    attachments: structuredClone(entry.attachments),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}
