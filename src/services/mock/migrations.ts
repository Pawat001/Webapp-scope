import { emptyScoreInput, pendingReview } from "@/domain/factories";
import { PARTICIPATION_ROLE_FACT_ID } from "@/domain/types";
import type {
  AssessmentNode,
  AssessmentRecord,
  AssessmentVersion,
  AuditEvent,
  EntryDecision,
  EntryReview,
  EntryScoreInput,
  EvaluationPeriod,
  EvidenceAssessment,
  HistoricalAttachment,
  Id,
  LegacyAssessmentSnapshot,
  ReviewEvent,
  Role,
  Submission,
  User,
  WorkEntry,
  WorkloadEntry,
} from "@/domain/types";

type LegacyUser = Omit<User, "role"> & { role: Role | "reviewer" };

export interface MockDbV1 {
  schema: 1;
  users: LegacyUser[];
  periods: EvaluationPeriod[];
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
  schema: 2;
  users: User[];
  periods: EvaluationPeriod[];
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
}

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

export function migrateMockDb(input: unknown): MockDb {
  assert(isRecord(input), "ไม่สามารถอ่านฐานข้อมูลได้: รูปแบบ root ไม่ถูกต้อง");
  if (input["schema"] === 2) {
    const compatible = structuredClone(input);
    if (!("archivedWorkloadEntries" in compatible)) compatible["archivedWorkloadEntries"] = [];
    if (!("archivedAttachments" in compatible)) compatible["archivedAttachments"] = [];
    validateMockDb(compatible);
    return compatible;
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

  const migrated: MockDb = {
    schema: 2,
    users,
    periods: structuredClone(v1.periods),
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
  validateMockDb(migrated);
  return migrated;
}

function assertIds(items: Array<{ id: string }>, field: string): void {
  const ids = new Set<string>();
  for (const item of items) {
    assert(!ids.has(item.id), `ฐานข้อมูลไม่ถูกต้อง: พบ ID ซ้ำใน ${field}`);
    ids.add(item.id);
  }
}

export function validateMockDb(value: unknown): asserts value is MockDb {
  assert(isRecord(value) && value["schema"] === 2, "ฐานข้อมูล V2 ไม่ถูกต้อง");
  for (const field of [
    "users",
    "periods",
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
  ]) {
    assertArray(value[field], field);
  }

  const db = value as unknown as MockDb;
  assertIds(db.users, "users");
  assertIds(db.periods, "periods");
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

  const submissions = new Map(db.submissions.map((item) => [item.id, item]));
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
    schema: 2,
    users: structuredClone(runtime.users),
    periods: structuredClone(runtime.periods),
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
    runtime.archivedWorkloadEntries.some(
      (entry) => entry.id === state.workloadEntryId,
    ),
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
