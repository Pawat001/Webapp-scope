/**
 * Prototype implementation of AssessmentService backed by browser storage.
 * This is NOT a backend: data lives only in the current browser.
 */
import { createNode as makeNode, newId, pendingReview } from "@/domain/factories";
import {
  buildFacultyMonitoringSummaries,
  buildMonitoringRows,
  computeMonitoringCounts,
  emptyMonitoringCounts,
} from "@/domain/monitoring";
import {
  entryScore,
  computeEntryScore,
  computeTotals,
  grandTotal,
  maxEntryScore,
  validateApprovedScore,
} from "@/domain/scoring";
import {
  cloneNodes,
  descendantIds,
  duplicateSubtree,
  insertNode,
  moveNode,
  removeSubtree,
  setSubtreeStatus,
} from "@/domain/tree";
import type {
  AssessmentNode,
  AuditArea,
  EntryDecision,
  EvidenceAssessment,
  EvidenceAssessmentStatus,
  HrFacultyAssignment,
  Id,
  PeriodRoster,
  PeriodRosterEntry,
  PeriodStatus,
  PersonnelCategory,
  ReviewEvent,
  Role,
  User,
  WorkEntry,
} from "@/domain/types";
import {
  isKnowledgeRichTextDocument,
  knowledgeCoverBlobKey,
  knowledgeCoverFileError,
  type KnowledgeArticle,
  type KnowledgeArticleInput,
  type KnowledgeAttachment,
  type KnowledgeCategory,
  type KnowledgeCategoryInput,
  type KnowledgeCoverImage,
} from "@/domain/knowledge";
import {
  evidenceRule,
  fileRuleForField,
  isFileField,
  validateFieldInput,
  validateFile,
  validateWorkloadEntry,
} from "@/domain/validation";
import {
  applyReviewAction,
  canCorrectEntry,
  canCreateEntryInSubmission,
  canPersonnelEdit,
  canReviewEntries,
  isPeriodOpenForPersonnelWrites,
  statusAfterSubmit,
} from "@/domain/workflow";
import {
  ServiceError,
  type AdminAssessmentView,
  type AdminMonitoringDashboardView,
  type AssessmentService,
  type EvidenceReviewInput,
  type HrDashboardCategoryFilter,
  type HrFacultyDashboardView,
  type PeriodInput,
  type PersonnelWorkloadCriterion,
  type PersonnelWorkloadField,
  type PersonnelWorkloadView,
  type PersonnelPublishedResult,
} from "../assessment-service";
import {
  hydrateMockDb,
  MockDbMigrationError,
  migrateMockDb,
  persistMockDb,
  workloadDataFromEntry,
  type MockDb,
  type MockRuntimeDb,
} from "./migrations";
import { buildSeed } from "./seed";
import type { FileStore, KeyValueStore } from "./stores";

export const MOCK_DB_KEY = "awa.prototype.db.v1";

export interface MockServiceDeps {
  kv: KeyValueStore;
  files: FileStore;
  getActorId: () => Id | null;
  /** Simulated network latency in milliseconds. */
  delayMs?: number;
  now?: () => number;
}

const serviceResetters = new WeakMap<AssessmentService, () => Promise<void>>();

function maximumEntryScore(node: AssessmentNode): number | null {
  if (!node.acceptsEntries || node.scoring.mode === "none") return 0;
  const baseMaximum = maxEntryScore({ ...node.scoring, multiplierFieldId: null });
  if (baseMaximum === null || !Number.isFinite(baseMaximum)) return null;

  let maximum = Math.max(0, baseMaximum);
  if (node.scoring.multiplierFieldId) {
    const field = node.fields.find((item) => item.id === node.scoring.multiplierFieldId);
    if (!field || field.type !== "number") return null;
    if (field.max === null) {
      maximum = maximum > 0 ? Number.POSITIVE_INFINITY : 0;
    } else {
      if (!Number.isFinite(field.max)) return null;
      maximum *= Math.max(0, field.max);
    }
  }

  if (node.scoring.cap !== null) {
    if (!Number.isFinite(node.scoring.cap) || node.scoring.cap < 0) return null;
    maximum = Math.min(maximum, node.scoring.cap);
  }
  return maximum;
}

function maximumConfiguredScore(nodes: AssessmentNode[]): number | null {
  const children = new Map<Id | null, AssessmentNode[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
  }

  const visit = (node: AssessmentNode): number | null => {
    const perEntryMaximum = maximumEntryScore(node);
    if (perEntryMaximum === null) return null;
    let total =
      node.acceptsEntries && node.allowMultipleEntries && perEntryMaximum > 0
        ? Number.POSITIVE_INFINITY
        : perEntryMaximum;
    for (const child of children.get(node.id) ?? []) {
      const childMaximum = visit(child);
      if (childMaximum === null) return null;
      total += childMaximum;
    }
    if (node.scoring.cap !== null) {
      if (!Number.isFinite(node.scoring.cap) || node.scoring.cap < 0) return null;
      total = Math.min(total, node.scoring.cap);
    }
    return total;
  };

  let total = 0;
  for (const root of children.get(null) ?? []) {
    const rootMaximum = visit(root);
    if (rootMaximum === null) return null;
    total += rootMaximum;
  }
  return Number.isFinite(total) ? Math.round(total * 100) / 100 : null;
}

const ACTIVE_EMPLOYMENT_STATUSES = new Set(["ปฏิบัติงาน", "ปฏิบัติงาน (ข้อมูลจำลอง)"]);

function isActiveEmploymentStatus(status: string): boolean {
  return ACTIVE_EMPLOYMENT_STATUSES.has(status.trim());
}

function normalizeEligibleCategories(categories?: PersonnelCategory[]): PersonnelCategory[] {
  if (!categories) return ["academic"];
  if (!Array.isArray(categories) || categories.length === 0) {
    throw new ServiceError("VALIDATION", "กรุณาระบุกลุ่มบุคลากรที่มีสิทธิ์อย่างน้อย 1 ประเภท");
  }
  const unique: PersonnelCategory[] = [];
  for (const category of categories) {
    if (category !== "academic" && category !== "support") {
      throw new ServiceError("VALIDATION", "กลุ่มบุคลากรที่มีสิทธิ์ไม่ถูกต้อง");
    }
    if (!unique.includes(category)) unique.push(category);
  }
  return unique;
}

function validateCategoryFilter(filter: string): HrDashboardCategoryFilter {
  if (filter !== "academic" && filter !== "support" && filter !== "all") {
    throw new ServiceError("VALIDATION", "ตัวกรองกลุ่มบุคลากรไม่ถูกต้อง");
  }
  return filter;
}

/** Admin-only reset helper for prototype storage; never exposed on AssessmentService. */
export async function resetMockService(service: AssessmentService): Promise<void> {
  const resetter = serviceResetters.get(service);
  if (!resetter) {
    throw new ServiceError("UNKNOWN", "ไม่พบบริการสำหรับคืนค่าข้อมูล");
  }
  await resetter();
}

export function createMockService(deps: MockServiceDeps): AssessmentService {
  const now = deps.now ?? (() => Date.now());
  const iso = () => new Date(now()).toISOString();
  const delay = deps.delayMs ?? 0;
  let cache: MockRuntimeDb | null = null;
  let persistedCache: MockDb | null = null;

  const db = (): MockRuntimeDb => {
    if (cache) return cache;
    const raw = deps.kv.get(MOCK_DB_KEY);
    if (raw !== null) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        throw new MockDbMigrationError("อ่านข้อมูลที่บันทึกไว้ไม่ได้ (JSON ไม่ถูกต้อง) ข้อมูลเดิมยังไม่ถูกแก้ไข");
      }
      const schema =
        typeof parsed === "object" && parsed !== null && "schema" in parsed
          ? (parsed as { schema?: unknown }).schema
          : undefined;
      const migrated = migrateMockDb(parsed);
      if (schema !== 9) {
        try {
          deps.kv.set(MOCK_DB_KEY, JSON.stringify(migrated));
        } catch {
          throw new MockDbMigrationError("บันทึกฐานข้อมูลหลัง migration ไม่สำเร็จ ข้อมูลเดิมยังคงอยู่");
        }
      }
      persistedCache = migrated;
      cache = hydrateMockDb(migrated);
      return cache;
    }
    persistedCache = buildSeed(now());
    cache = hydrateMockDb(persistedCache);
    return cache;
  };
  const commit = () => {
    const current = db();
    const next = persistMockDb(current, persistedCache ?? buildSeed(now()), () => newId("asm"));
    try {
      deps.kv.set(MOCK_DB_KEY, JSON.stringify(next));
    } catch {
      throw new ServiceError("UNKNOWN", "พื้นที่จัดเก็บของเบราว์เซอร์เต็ม ไม่สามารถบันทึกข้อมูลตัวอย่างได้");
    }
    current.assessments = structuredClone(next.assessments);
    current.legacyEntryStates = structuredClone(next.legacyEntryStates);
    persistedCache = next;
  };
  const wait = () =>
    delay > 0 ? new Promise<void>((r) => setTimeout(r, delay)) : Promise.resolve();
  const copy = <T>(value: T): T => structuredClone(value);

  const actor = (): User => {
    const user = db().users.find((u) => u.id === deps.getActorId());
    if (!user) throw new ServiceError("FORBIDDEN", "ไม่พบผู้ใช้งานปัจจุบัน");
    return user;
  };
  const requireRole = (...roles: Role[]): User => {
    const user = actor();
    if (!roles.includes(user.role)) throw new ServiceError("FORBIDDEN", "ท่านไม่มีสิทธิ์ดำเนินการนี้");
    return user;
  };
  const activeHrAssignmentsForUser = (userId: Id): HrFacultyAssignment[] =>
    db().hrAssignments.filter(
      (assignment) => assignment.userId === userId && assignment.status === "active",
    );
  const requireHrFacultyScope = (facultyId: Id) => {
    const user = actor();
    const faculty = find(db().faculties, facultyId, "คณะ");
    const assignment = activeHrAssignmentsForUser(user.id).find(
      (item) => item.facultyId === faculty.id,
    );
    if (!assignment) {
      throw new ServiceError("FORBIDDEN", "ท่านไม่มีสิทธิ์ HR สำหรับคณะนี้");
    }
    return { user, faculty, assignment };
  };
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  const assertNoForgedIdentity = (payload: Record<string, unknown>, expectedOwnerId?: Id) => {
    if ("role" in payload && payload["role"] !== undefined) {
      throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุบทบาทผู้ใช้งานในคำขอได้");
    }
    if ("actorId" in payload && payload["actorId"] !== undefined) {
      throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ดำเนินการแทนระบบได้");
    }
    if ("reviewerId" in payload && payload["reviewerId"] !== undefined) {
      throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ตรวจแทนระบบได้");
    }
    if (
      "userId" in payload &&
      payload["userId"] !== undefined &&
      (expectedOwnerId === undefined || payload["userId"] !== expectedOwnerId)
    ) {
      throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุเจ้าของข้อมูลแทนระบบได้");
    }
  };
  const audit = (
    area: AuditArea,
    message: string,
    meta?: { action?: string; targetType?: string; targetId?: Id },
  ) => {
    const list = db().auditEvents;
    list.unshift({
      id: newId("aud"),
      actorId: actor().id,
      area,
      ...(meta?.action ? { action: meta.action } : {}),
      ...(meta?.targetType ? { targetType: meta.targetType } : {}),
      ...(meta?.targetId ? { targetId: meta.targetId } : {}),
      message,
      at: iso(),
    });
    list.length = Math.min(list.length, 200);
  };
  const find = <T extends { id: Id }>(list: T[], id: Id, what: string): T => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new ServiceError("NOT_FOUND", `ไม่พบ${what}`);
    return item;
  };
  const userName = (id: Id) => db().users.find((u) => u.id === id)?.name ?? "ผู้ใช้";
  const knowledgeBlobKey = (id: Id) => `knowledge:${id}`;
  const mutateKnowledge = (mutate: (data: MockRuntimeDb) => void) => {
    const previous = cache;
    cache = copy(db());
    try {
      mutate(cache);
      commit();
    } catch (error) {
      cache = previous;
      throw error;
    }
  };
  const validateCategoryInput = (input: KnowledgeCategoryInput): KnowledgeCategoryInput => {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      typeof input.name !== "string" ||
      input.name.trim().length === 0 ||
      typeof input.description !== "string" ||
      !Number.isInteger(input.sortOrder) ||
      input.sortOrder < 0
    ) {
      throw new ServiceError("VALIDATION", "ข้อมูลหมวดหมู่ไม่ถูกต้อง");
    }
    return {
      name: input.name.trim(),
      description: input.description,
      sortOrder: input.sortOrder,
    };
  };
  const validateArticleInput = (input: KnowledgeArticleInput): KnowledgeArticleInput => {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      typeof input.title !== "string" ||
      input.title.trim().length === 0 ||
      !["news", "guide", "criteria", "document"].includes(input.type) ||
      typeof input.categoryId !== "string" ||
      input.categoryId.length === 0 ||
      typeof input.isFeatured !== "boolean" ||
      !isKnowledgeRichTextDocument(input.richTextContent)
    ) {
      throw new ServiceError("VALIDATION", "ข้อมูลบทความไม่ถูกต้อง");
    }
    return {
      title: input.title.trim(),
      type: input.type,
      categoryId: input.categoryId,
      richTextContent: copy(input.richTextContent),
      isFeatured: input.isFeatured,
    };
  };
  const requireReadableArticle = (id: Id, user: User): KnowledgeArticle => {
    const article = find(db().knowledgeArticles, id, "บทความ");
    if (
      user.role === "personnel" &&
      (article.status !== "published" || article.archivedAt !== null)
    ) {
      throw new ServiceError("FORBIDDEN", "ท่านเข้าถึงได้เฉพาะบทความที่เผยแพร่แล้ว");
    }
    return article;
  };
  const knowledgeBlobIsReferenced = (blobKey: string): boolean => {
    const data = db();
    if (data.knowledgeAttachments.some((attachment) => attachment.blobKey === blobKey)) return true;
    if (data.knowledgeArticles.some((article) => article.coverImage?.blobKey === blobKey)) {
      return true;
    }
    const legacyAttachments = [
      ...data.entries.flatMap((entry) => entry.attachments),
      ...data.archivedWorkloadEntries.flatMap((entry) => entry.attachments),
      ...data.archivedAttachments.map((item) => item.attachment),
    ];
    return legacyAttachments.some((attachment) => attachment.id === blobKey);
  };
  const removeArticleCoverBlobBestEffort = async (blobKey: string) => {
    if (knowledgeBlobIsReferenced(blobKey)) return;
    try {
      await deps.files.remove(blobKey);
    } catch (error) {
      console.error(
        `Knowledge cover blob cleanup failed; unreferenced blob ${blobKey} remains for later cleanup.`,
        error,
      );
    }
  };

  const isLocked = (versionId: Id) =>
    db().periods.some((p) => p.versionId === versionId && p.status === "closed");
  const assertEditable = (versionId: Id) => {
    requireRole("admin");
    if (isLocked(versionId)) {
      throw new ServiceError(
        "VERSION_LOCKED",
        "เกณฑ์ฉบับนี้ถูกใช้ในรอบการประเมินที่ปิดแล้ว จึงแก้ไขไม่ได้ กรุณาสร้างฉบับใหม่จากฉบับนี้",
      );
    }
  };
  const versionNodes = (versionId: Id) => db().nodes.filter((n) => n.versionId === versionId);
  const replaceVersionNodes = (versionId: Id, next: AssessmentNode[]) => {
    const data = db();
    data.nodes = [...data.nodes.filter((n) => n.versionId !== versionId), ...next];
  };
  const usageOf = (nodeIds: Id[]) => {
    const set = new Set(nodeIds);
    return db().entries.filter((e) => set.has(e.nodeId)).length;
  };

  const pushEvent = (event: Partial<ReviewEvent> & Pick<ReviewEvent, "submissionId" | "kind">) => {
    const full: ReviewEvent = {
      id: newId("rev"),
      entryId: null,
      actorId: actor().id,
      fromStatus: null,
      toStatus: null,
      decision: null,
      previousScore: null,
      newScore: null,
      comment: "",
      at: iso(),
      ...event,
    };
    db().reviewEvents.push(full);
    return full;
  };

  const validatePeriodInput = (input: unknown): PeriodInput => {
    if (!isRecord(input)) {
      throw new ServiceError("VALIDATION", "ข้อมูลรอบการประเมินไม่ถูกต้อง");
    }
    assertNoForgedIdentity(input);
    if (
      typeof input["name"] !== "string" ||
      input["name"].trim().length === 0 ||
      typeof input["startDate"] !== "string" ||
      input["startDate"].trim().length === 0 ||
      typeof input["endDate"] !== "string" ||
      input["endDate"].trim().length === 0 ||
      typeof input["versionId"] !== "string" ||
      input["versionId"].trim().length === 0
    ) {
      throw new ServiceError("VALIDATION", "ข้อมูลรอบการประเมินไม่ครบถ้วน");
    }
    if (input["endDate"] < input["startDate"]) {
      throw new ServiceError("VALIDATION", "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น");
    }
    return {
      name: input["name"].trim(),
      startDate: input["startDate"],
      endDate: input["endDate"],
      versionId: input["versionId"],
    };
  };
  const validateSubmissionContext = (submissionId: Id) => {
    const data = db();
    const submission = find(data.submissions, submissionId, "แบบประเมิน");
    const period = find(data.periods, submission.periodId, "รอบการประเมิน");
    const version = find(data.versions, submission.versionId, "ฉบับเกณฑ์");
    const owner = find(data.users, submission.userId, "ผู้ใช้");
    if (submission.versionId !== period.versionId) {
      throw new ServiceError("CONFLICT", "ฉบับเกณฑ์ของแบบประเมินไม่ตรงกับรอบการประเมิน");
    }
    return { submission, period, version, owner };
  };

  /** Loads an entry and checks that the current staff member may still edit it. */
  const editableEntry = (entryId: Id) => {
    const personnel = requireRole("personnel");
    const entry = find(db().entries, entryId, "รายการภาระงาน");
    const { submission, period } = validateSubmissionContext(entry.submissionId);
    if (submission.userId !== personnel.id)
      throw new ServiceError("FORBIDDEN", "ท่านแก้ไขได้เฉพาะแบบประเมินของตนเอง");
    if (!isPeriodOpenForPersonnelWrites(period.status)) {
      throw new ServiceError("CONFLICT", "รอบการประเมินนี้ไม่ได้เปิดรับข้อมูล จึงแก้ไขไม่ได้");
    }
    if (!canPersonnelEdit(submission.status)) {
      throw new ServiceError("CONFLICT", "แบบประเมินนี้ส่งแล้ว จึงแก้ไขไม่ได้");
    }
    if (!canCorrectEntry(submission.status, entry.review.decision)) {
      throw new ServiceError("CONFLICT", "แก้ไขได้เฉพาะรายการที่ผู้ตรวจส่งกลับมาให้แก้ไขเท่านั้น");
    }
    const node = find(db().nodes, entry.nodeId, "เกณฑ์");
    if (node.versionId !== submission.versionId) {
      throw new ServiceError("VALIDATION", "เกณฑ์ไม่ตรงกับฉบับของแบบประเมิน");
    }
    return { entry, submission, period, node };
  };
  const touch = (entry: WorkEntry, submissionId: Id) => {
    entry.updatedAt = iso();
    find(db().submissions, submissionId, "แบบประเมิน").updatedAt = iso();
  };
  const archiveAttachment = (entry: WorkEntry, attachment: WorkEntry["attachments"][number]) => {
    const data = db();
    data.archivedAttachments.push({
      submissionId: entry.submissionId,
      workloadEntryId: entry.id,
      attachment: copy(attachment),
    });
  };

  const service: AssessmentService = {
    async listCategories() {
      await wait();
      const user = actor();
      const data = db();
      const visibleIds =
        user.role === "admin"
          ? null
          : new Set(
              data.knowledgeArticles
                .filter((article) => article.status === "published" && article.archivedAt === null)
                .map((article) => article.categoryId),
            );
      return copy(
        data.knowledgeCategories
          .filter((category) => visibleIds === null || visibleIds.has(category.id))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
      );
    },
    async createCategory(input) {
      await wait();
      const user = requireRole("admin");
      const valid = validateCategoryInput(input);
      const category: KnowledgeCategory = {
        id: newId("kcat"),
        ...valid,
        createdAt: iso(),
        updatedAt: iso(),
        createdBy: user.id,
        updatedBy: user.id,
      };
      mutateKnowledge((data) => data.knowledgeCategories.push(category));
      return copy(category);
    },
    async updateCategory(id, input) {
      await wait();
      const user = requireRole("admin");
      const valid = validateCategoryInput(input);
      mutateKnowledge((data) => {
        const category = find(data.knowledgeCategories, id, "หมวดหมู่");
        Object.assign(category, valid, { updatedAt: iso(), updatedBy: user.id });
      });
      return copy(find(db().knowledgeCategories, id, "หมวดหมู่"));
    },
    async deleteCategory(id) {
      await wait();
      requireRole("admin");
      mutateKnowledge((data) => {
        const category = find(data.knowledgeCategories, id, "หมวดหมู่");
        if (data.knowledgeArticles.some((article) => article.categoryId === id)) {
          throw new ServiceError("CONFLICT", "ยังมีบทความใช้งานหมวดหมู่นี้อยู่");
        }
        data.knowledgeCategories = data.knowledgeCategories.filter(
          (item) => item.id !== category.id,
        );
      });
    },
    async listArticles() {
      await wait();
      const user = actor();
      return copy(
        db()
          .knowledgeArticles.filter(
            (article) =>
              user.role === "admin" ||
              (article.status === "published" && article.archivedAt === null),
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
    },
    async getArticleById(id) {
      await wait();
      return copy(requireReadableArticle(id, actor()));
    },
    async createArticle(input) {
      await wait();
      const user = requireRole("admin");
      const valid = validateArticleInput(input);
      find(db().knowledgeCategories, valid.categoryId, "หมวดหมู่");
      const article: KnowledgeArticle = {
        id: newId("kart"),
        ...valid,
        status: "draft",
        attachmentIds: [],
        coverImage: null,
        publishedAt: null,
        archivedAt: null,
        createdAt: iso(),
        updatedAt: iso(),
        createdBy: user.id,
        updatedBy: user.id,
      };
      mutateKnowledge((data) => data.knowledgeArticles.push(article));
      return copy(article);
    },
    async updateArticle(id, patch) {
      await wait();
      const user = requireRole("admin");
      if (typeof patch !== "object" || patch === null || Array.isArray(patch))
        throw new ServiceError("VALIDATION", "ข้อมูลบทความไม่ถูกต้อง");
      const existing = find(db().knowledgeArticles, id, "บทความ");
      const valid = validateArticleInput({
        title: patch.title ?? existing.title,
        type: patch.type ?? existing.type,
        categoryId: patch.categoryId ?? existing.categoryId,
        richTextContent: patch.richTextContent ?? existing.richTextContent,
        isFeatured: patch.isFeatured ?? existing.isFeatured,
      });
      find(db().knowledgeCategories, valid.categoryId, "หมวดหมู่");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, id, "บทความ");
        Object.assign(article, valid, { updatedAt: iso(), updatedBy: user.id });
      });
      return copy(find(db().knowledgeArticles, id, "บทความ"));
    },
    async publishArticle(id) {
      await wait();
      const user = requireRole("admin");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, id, "บทความ");
        if (article.archivedAt !== null) throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
        article.status = "published";
        article.publishedAt = iso();
        article.updatedAt = iso();
        article.updatedBy = user.id;
      });
      return copy(find(db().knowledgeArticles, id, "บทความ"));
    },
    async unpublishArticle(id) {
      await wait();
      const user = requireRole("admin");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, id, "บทความ");
        article.status = "draft";
        article.publishedAt = null;
        article.updatedAt = iso();
        article.updatedBy = user.id;
      });
      return copy(find(db().knowledgeArticles, id, "บทความ"));
    },
    async archiveArticle(id) {
      await wait();
      const user = requireRole("admin");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, id, "บทความ");
        article.archivedAt = iso();
        article.updatedAt = iso();
        article.updatedBy = user.id;
      });
      return copy(find(db().knowledgeArticles, id, "บทความ"));
    },
    async setFeatured(id, isFeatured) {
      await wait();
      const user = requireRole("admin");
      if (typeof isFeatured !== "boolean")
        throw new ServiceError("VALIDATION", "สถานะข่าวเด่นไม่ถูกต้อง");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, id, "บทความ");
        article.isFeatured = isFeatured;
        article.updatedAt = iso();
        article.updatedBy = user.id;
      });
      return copy(find(db().knowledgeArticles, id, "บทความ"));
    },
    async listKnowledgeAttachments(articleId) {
      await wait();
      const user = actor();
      const article = requireReadableArticle(articleId, user);
      const attachments = db().knowledgeAttachments.filter(
        (attachment) =>
          attachment.articleId === article.id && article.attachmentIds.includes(attachment.id),
      );
      return copy(attachments.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt)));
    },
    async addKnowledgeAttachment(articleId, file) {
      await wait();
      const user = requireRole("admin");
      const article = find(db().knowledgeArticles, articleId, "บทความ");
      if (article.archivedAt !== null) throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
      if (
        typeof File === "undefined" ||
        !(file instanceof File) ||
        typeof file.name !== "string" ||
        file.name.trim().length === 0 ||
        !Number.isFinite(file.size) ||
        file.size < 0
      ) {
        throw new ServiceError("VALIDATION", "ไฟล์แนบไม่ถูกต้อง");
      }
      const id = newId("katt");
      const blobKey = knowledgeBlobKey(id);
      if (await deps.files.get(blobKey)) {
        throw new ServiceError("CONFLICT", "พบการอ้างอิงไฟล์ซ้ำ กรุณาลองอีกครั้ง");
      }
      const attachment: KnowledgeAttachment = {
        id,
        articleId,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        blobKey,
        uploadedAt: iso(),
        uploadedBy: user.id,
      };
      await deps.files.put(blobKey, file);
      try {
        mutateKnowledge((data) => {
          const currentArticle = find(data.knowledgeArticles, articleId, "บทความ");
          if (currentArticle.archivedAt !== null)
            throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
          data.knowledgeAttachments.push(attachment);
          currentArticle.attachmentIds.push(id);
          currentArticle.updatedAt = iso();
          currentArticle.updatedBy = user.id;
        });
      } catch (error) {
        if (!knowledgeBlobIsReferenced(blobKey)) await deps.files.remove(blobKey);
        throw error;
      }
      return copy(attachment);
    },
    async removeKnowledgeAttachment(articleId, attachmentId) {
      await wait();
      requireRole("admin");
      const attachment = find(db().knowledgeAttachments, attachmentId, "ไฟล์แนบ");
      if (attachment.articleId !== articleId)
        throw new ServiceError("VALIDATION", "ไฟล์แนบนี้ไม่ได้อยู่ในบทความที่ระบุ");
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, articleId, "บทความ");
        const stored = find(data.knowledgeAttachments, attachmentId, "ไฟล์แนบ");
        if (stored.articleId !== article.id || !article.attachmentIds.includes(stored.id))
          throw new ServiceError("VALIDATION", "ความสัมพันธ์ของไฟล์แนบไม่ถูกต้อง");
        article.attachmentIds = article.attachmentIds.filter((id) => id !== stored.id);
        article.updatedAt = iso();
        article.updatedBy = actor().id;
        data.knowledgeAttachments = data.knowledgeAttachments.filter(
          (item) => item.id !== stored.id,
        );
      });
      if (
        attachment.blobKey === knowledgeBlobKey(attachment.id) &&
        !knowledgeBlobIsReferenced(attachment.blobKey)
      ) {
        await deps.files.remove(attachment.blobKey);
      }
    },
    async getKnowledgeAttachment(articleId, attachmentId) {
      await wait();
      const user = actor();
      const article = requireReadableArticle(articleId, user);
      const attachment = find(db().knowledgeAttachments, attachmentId, "ไฟล์แนบ");
      if (attachment.articleId !== article.id || !article.attachmentIds.includes(attachment.id)) {
        throw new ServiceError("FORBIDDEN", "ท่านเข้าถึงไฟล์แนบนี้ไม่ได้");
      }
      return deps.files.get(attachment.blobKey);
    },
    async setArticleCover(articleId, file) {
      await wait();
      const user = requireRole("admin");
      const current = find(db().knowledgeArticles, articleId, "บทความ");
      if (current.archivedAt !== null) throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
      if (typeof File === "undefined" || !(file instanceof File)) {
        throw new ServiceError("VALIDATION", "ไฟล์ภาพปกไม่ถูกต้อง");
      }
      const coverError = knowledgeCoverFileError({
        name: file.name,
        type: file.type,
        size: file.size,
      });
      if (coverError) throw new ServiceError("VALIDATION", coverError);
      const blobKey = knowledgeCoverBlobKey(articleId, newId("kcov"));
      const previousKey = current.coverImage?.blobKey ?? null;
      const cover: KnowledgeCoverImage = {
        blobKey,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        uploadedAt: iso(),
        uploadedBy: user.id,
      };
      await deps.files.put(blobKey, file);
      try {
        mutateKnowledge((data) => {
          const article = find(data.knowledgeArticles, articleId, "บทความ");
          if (article.archivedAt !== null)
            throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
          article.coverImage = cover;
          article.updatedAt = iso();
          article.updatedBy = user.id;
        });
      } catch (error) {
        // Roll back the new blob; the previous cover file is untouched.
        await removeArticleCoverBlobBestEffort(blobKey);
        throw error;
      }
      // Only after a successful save, remove the replaced cover file.
      if (previousKey !== null && previousKey !== blobKey) {
        await removeArticleCoverBlobBestEffort(previousKey);
      }
      return copy(find(db().knowledgeArticles, articleId, "บทความ"));
    },
    async removeArticleCover(articleId) {
      await wait();
      const user = requireRole("admin");
      const current = find(db().knowledgeArticles, articleId, "บทความ");
      if (current.archivedAt !== null) throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
      const previousKey = current.coverImage?.blobKey ?? null;
      if (previousKey === null) return copy(current);
      mutateKnowledge((data) => {
        const article = find(data.knowledgeArticles, articleId, "บทความ");
        if (article.archivedAt !== null) throw new ServiceError("CONFLICT", "เก็บบทความนี้เข้าคลังแล้ว");
        article.coverImage = null;
        article.updatedAt = iso();
        article.updatedBy = user.id;
      });
      await removeArticleCoverBlobBestEffort(previousKey);
      return copy(find(db().knowledgeArticles, articleId, "บทความ"));
    },
    async getArticleCover(articleId) {
      await wait();
      const user = actor();
      const article = requireReadableArticle(articleId, user);
      const cover = article.coverImage;
      if (!cover) return null;
      return deps.files.get(cover.blobKey);
    },

    async listUsers() {
      await wait();
      const me = actor();
      return copy(
        me.role === "admin" ? db().users : db().users.filter((user) => user.id === me.id),
      );
    },
    async getMyEmployeeProfile() {
      await wait();
      const personnel = requireRole("personnel");
      const profile = db().employeeProfiles.find((item) => item.userId === personnel.id);
      if (!profile) throw new ServiceError("NOT_FOUND", "ไม่พบโปรไฟล์บุคลากร");
      return copy(profile);
    },
    async getSubmissionOwnerProfile(submissionId) {
      await wait();
      requireRole("admin");
      const data = db();
      const submission = find(data.submissions, submissionId, "แบบประเมิน");
      const profile = data.employeeProfiles.find((item) => item.userId === submission.userId);
      if (!profile) throw new ServiceError("NOT_FOUND", "ไม่พบโปรไฟล์เจ้าของแบบประเมิน");
      return copy({
        profile,
        assessmentProfileSnapshot: submission.assessmentProfileSnapshot ?? null,
      });
    },

    // ---- Organization & HR Scope ----
    async listFaculties() {
      await wait();
      requireRole("admin");
      return copy(db().faculties);
    },
    async listHrAssignments() {
      await wait();
      requireRole("admin");
      return copy(db().hrAssignments).sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
    },
    async assignHrFaculty(input) {
      await wait();
      const admin = requireRole("admin");
      const data = db();
      const user = find(data.users, input.userId, "ผู้ใช้");
      const faculty = find(data.faculties, input.facultyId, "คณะ");
      const duplicate = data.hrAssignments.find(
        (item) =>
          item.userId === user.id && item.facultyId === faculty.id && item.status === "active",
      );
      if (duplicate) {
        throw new ServiceError("CONFLICT", "ผู้ใช้นี้มีสิทธิ์ HR ในคณะนี้อยู่แล้ว");
      }
      const assignment: HrFacultyAssignment = {
        id: newId("hr"),
        userId: user.id,
        facultyId: faculty.id,
        assignedBy: admin.id,
        assignedAt: iso(),
        status: "active",
        revokedBy: null,
        revokedAt: null,
      };
      data.hrAssignments.push(assignment);
      audit("submission", `มอบสิทธิ์ HR คณะ ${faculty.name} ให้ ${user.name}`, {
        action: "hr.assign",
        targetType: "hr_assignment",
        targetId: assignment.id,
      });
      commit();
      return copy(assignment);
    },
    async revokeHrFaculty(assignmentId) {
      await wait();
      const admin = requireRole("admin");
      const data = db();
      const assignment = find(data.hrAssignments, assignmentId, "สิทธิ์ HR");
      if (assignment.status === "revoked") {
        throw new ServiceError("CONFLICT", "สิทธิ์ HR นี้ถูกยกเลิกแล้ว");
      }
      assignment.status = "revoked";
      assignment.revokedBy = admin.id;
      assignment.revokedAt = iso();
      const user = data.users.find((item) => item.id === assignment.userId);
      const faculty = data.faculties.find((item) => item.id === assignment.facultyId);
      audit(
        "submission",
        `ยกเลิกสิทธิ์ HR คณะ ${faculty?.name ?? assignment.facultyId} ของ ${user?.name ?? assignment.userId}`,
        {
          action: "hr.revoke",
          targetType: "hr_assignment",
          targetId: assignment.id,
        },
      );
      commit();
      return copy(assignment);
    },
    async getMyHrScope() {
      await wait();
      const me = actor();
      const assignments = activeHrAssignmentsForUser(me.id);
      const facultyIds = new Set(assignments.map((item) => item.facultyId));
      const faculties = db().faculties.filter((faculty) => facultyIds.has(faculty.id));
      return copy({
        hasHrAccess: assignments.length > 0,
        faculties,
        assignments,
      });
    },
    async listHrFacultyAcademicPersonnel(facultyId) {
      await wait();
      requireHrFacultyScope(facultyId);
      return copy(
        db()
          .employeeProfiles.filter(
            (profile) =>
              profile.facultyId === facultyId && profile.personnelCategory === "academic",
          )
          .map((profile) => ({
            userId: profile.userId,
            employeeId: profile.employeeId,
            fullName: profile.fullName,
            position: profile.position,
            facultyId: profile.facultyId,
            facultyName: profile.facultyName,
            branchId: profile.branchId,
            branchName: profile.branchName,
            personnelCategory: profile.personnelCategory,
            employmentStatus: profile.employmentStatus,
          })),
      );
    },
    async getHrFacultyDashboard(
      facultyId,
      periodId,
      categoryFilter = "academic",
    ): Promise<HrFacultyDashboardView> {
      await wait();
      const { faculty } = requireHrFacultyScope(facultyId);
      const validFilter = validateCategoryFilter(categoryFilter);
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const periodSummary: HrFacultyDashboardView["period"] = {
        id: period.id,
        name: period.name,
        startDate: period.startDate,
        endDate: period.endDate,
        status: period.status,
        eligiblePersonnelCategories: period.eligiblePersonnelCategories,
      };
      const roster = data.periodRosters.find((item) => item.periodId === period.id);
      if (!roster) {
        return copy({
          faculty,
          period: periodSummary,
          rosterAvailability: "missing",
          rosterConfirmedAt: null,
          counts: emptyMonitoringCounts(),
          rows: [],
        });
      }
      if (roster.status !== "confirmed") {
        return copy({
          faculty,
          period: periodSummary,
          rosterAvailability: "draft",
          rosterConfirmedAt: null,
          counts: emptyMonitoringCounts(),
          rows: [],
        });
      }

      const rows = buildMonitoringRows({
        roster,
        period,
        submissions: data.submissions,
        facultyId: faculty.id,
        categoryFilter: validFilter,
      });

      return copy({
        faculty,
        period: periodSummary,
        rosterAvailability: "confirmed",
        rosterConfirmedAt: roster.confirmedAt,
        counts: computeMonitoringCounts(rows),
        rows,
      });
    },
    async getAdminMonitoringDashboard(
      periodId,
      facultyId = null,
      categoryFilter = "academic",
    ): Promise<AdminMonitoringDashboardView> {
      await wait();
      requireRole("admin");
      const validFilter = validateCategoryFilter(categoryFilter);
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const faculty = facultyId === null ? null : find(data.faculties, facultyId, "คณะ");
      const periodSummary: AdminMonitoringDashboardView["period"] = {
        id: period.id,
        name: period.name,
        startDate: period.startDate,
        endDate: period.endDate,
        status: period.status,
        eligiblePersonnelCategories: period.eligiblePersonnelCategories,
      };
      const roster = data.periodRosters.find((item) => item.periodId === period.id);
      if (!roster) {
        return copy({
          scopeFacultyId: faculty?.id ?? null,
          faculty,
          period: periodSummary,
          rosterAvailability: "missing",
          rosterConfirmedAt: null,
          counts: emptyMonitoringCounts(),
          facultySummaries: [],
          rows: [],
        });
      }
      if (roster.status !== "confirmed") {
        return copy({
          scopeFacultyId: faculty?.id ?? null,
          faculty,
          period: periodSummary,
          rosterAvailability: "draft",
          rosterConfirmedAt: null,
          counts: emptyMonitoringCounts(),
          facultySummaries: [],
          rows: [],
        });
      }

      const rows = buildMonitoringRows({
        roster,
        period,
        submissions: data.submissions,
        facultyId: faculty?.id ?? null,
        categoryFilter: validFilter,
      });
      const facultySummaries =
        faculty === null
          ? buildFacultyMonitoringSummaries({ faculties: data.faculties, rows })
          : [];

      return copy({
        scopeFacultyId: faculty?.id ?? null,
        faculty,
        period: periodSummary,
        rosterAvailability: "confirmed",
        rosterConfirmedAt: roster.confirmedAt,
        counts: computeMonitoringCounts(rows),
        facultySummaries,
        rows,
      });
    },

    // ---- Rounds ----
    async listPeriods() {
      await wait();
      actor();
      return copy(db().periods).sort((a, b) => b.startDate.localeCompare(a.startDate));
    },
    async createPeriod(input) {
      await wait();
      requireRole("admin");
      const valid = validatePeriodInput(input);
      const eligiblePersonnelCategories = normalizeEligibleCategories(
        input.eligiblePersonnelCategories,
      );
      find(db().versions, valid.versionId, "ฉบับเกณฑ์");
      const period = {
        id: newId("per"),
        status: "upcoming" as const,
        ...valid,
        eligiblePersonnelCategories,
        publishedAt: null,
        publishedBy: null,
      };
      db().periods.push(period);
      audit("period", `สร้างรอบการประเมิน ${period.name}`, {
        action: "period.create",
        targetType: "period",
        targetId: period.id,
      });
      commit();
      return copy(period);
    },
    async updatePeriod(id, input) {
      await wait();
      requireRole("admin");
      const valid = validatePeriodInput(input);
      const period = find(db().periods, id, "รอบการประเมิน");
      if (period.status === "closed")
        throw new ServiceError("CONFLICT", "รอบการประเมินที่ปิดแล้วแก้ไขไม่ได้");
      if (input.eligiblePersonnelCategories !== undefined) {
        const nextCategories = normalizeEligibleCategories(input.eligiblePersonnelCategories);
        const confirmedRoster = db().periodRosters.find(
          (item) => item.periodId === id && item.status === "confirmed",
        );
        const categoriesChanged =
          nextCategories.length !== period.eligiblePersonnelCategories.length ||
          nextCategories.some((item, index) => item !== period.eligiblePersonnelCategories[index]);
        if (confirmedRoster && categoriesChanged) {
          throw new ServiceError("CONFLICT", "ยืนยันรายชื่อผู้มีสิทธิ์ประเมินแล้ว จึงเปลี่ยนกลุ่มบุคลากรที่มีสิทธิ์ไม่ได้");
        }
        period.eligiblePersonnelCategories = nextCategories;
      }
      if (valid.versionId !== period.versionId) {
        if (db().submissions.some((s) => s.periodId === id)) {
          throw new ServiceError("CONFLICT", "มีแบบประเมินในรอบนี้แล้ว จึงเปลี่ยนฉบับเกณฑ์ไม่ได้");
        }
        find(db().versions, valid.versionId, "ฉบับเกณฑ์");
      }
      period.name = valid.name;
      period.startDate = valid.startDate;
      period.endDate = valid.endDate;
      period.versionId = valid.versionId;
      audit("period", `แก้ไขรอบการประเมิน ${period.name}`, {
        action: "period.update",
        targetType: "period",
        targetId: period.id,
      });
      commit();
      return copy(period);
    },
    async setPeriodStatus(id, status) {
      await wait();
      requireRole("admin");
      const validStatuses: PeriodStatus[] = ["upcoming", "open", "closed"];
      if (!validStatuses.includes(status)) {
        throw new ServiceError("VALIDATION", "สถานะรอบการประเมินไม่ถูกต้อง");
      }
      const period = find(db().periods, id, "รอบการประเมิน");
      const previousStatus = period.status;
      if (previousStatus === "upcoming" && status === "open") {
        const roster = db().periodRosters.find((item) => item.periodId === id);
        if (!roster || roster.status !== "confirmed") {
          throw new ServiceError("CONFLICT", "กรุณายืนยันรายชื่อผู้มีสิทธิ์ประเมิน (Period Roster) ก่อนเปิดรอบ");
        }
      }
      period.status = status;
      const action =
        previousStatus === "closed" && status === "open"
          ? "period.reopen"
          : status === "open"
            ? "period.open"
            : status === "closed"
              ? "period.close"
              : "period.set_upcoming";
      const label =
        action === "period.reopen"
          ? "เปิดรอบการประเมินอีกครั้ง"
          : status === "open"
            ? "เปิดรอบการประเมิน"
            : status === "closed"
              ? "ปิดรอบการประเมิน"
              : "ตั้งเป็นรอบถัดไป: รอบการประเมิน";
      audit("period", `${label} ${period.name}`, {
        action,
        targetType: "period",
        targetId: period.id,
      });
      commit();
      return copy(period);
    },
    async publishPeriod(id) {
      await wait();
      const publisher = requireRole("admin");
      const data = db();
      const period = find(data.periods, id, "รอบการประเมิน");
      if (period.publishedAt !== null) {
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้เผยแพร่ผลแล้ว");
      }
      const submissions = data.submissions.filter((submission) => submission.periodId === id);
      const unfinished = submissions.filter(
        (submission) => submission.status !== "approved" && submission.status !== "rejected",
      );
      if (unfinished.length > 0) {
        throw new ServiceError("CONFLICT", "ยังมีแบบประเมินที่ดำเนินการไม่เสร็จ จึงเผยแพร่ผลไม่ได้");
      }
      if (!submissions.some((submission) => submission.status === "approved")) {
        throw new ServiceError("CONFLICT", "ต้องมีแบบประเมินที่อนุมัติแล้วอย่างน้อย 1 ฉบับก่อนเผยแพร่ผล");
      }
      period.publishedAt = iso();
      period.publishedBy = publisher.id;
      audit("period", `เผยแพร่ผลการประเมิน ${period.name}`, {
        action: "period.publish_results",
        targetType: "period",
        targetId: period.id,
      });
      commit();
      return copy(period);
    },
    async unpublishPeriod(id, reason) {
      await wait();
      const publisher = requireRole("admin");
      if (typeof reason !== "string" || !reason.trim()) {
        throw new ServiceError("VALIDATION", "กรุณาระบุเหตุผลในการยกเลิกการเผยแพร่");
      }
      const period = find(db().periods, id, "รอบการประเมิน");
      if (period.publishedAt === null) {
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้ยังไม่ได้เผยแพร่ผล");
      }
      period.publishedAt = null;
      period.publishedBy = null;
      audit("period", `ยกเลิกการเผยแพร่ผล ${period.name}: ${reason.trim()}`, {
        action: "period.unpublish_results",
        targetType: "period",
        targetId: period.id,
      });
      commit();
      return copy(period);
    },
    async deletePeriod(id) {
      await wait();
      requireRole("admin");
      const data = db();
      const period = find(data.periods, id, "รอบการประเมิน");
      if (data.submissions.some((s) => s.periodId === id)) {
        throw new ServiceError("CONFLICT", "มีแบบประเมินในรอบนี้แล้ว จึงลบไม่ได้");
      }
      data.periods = data.periods.filter((p) => p.id !== id);
      data.periodRosters = data.periodRosters.filter((r) => r.periodId !== id);
      audit("period", `ลบรอบการประเมิน ${period.name}`, {
        action: "period.delete",
        targetType: "period",
        targetId: period.id,
      });
      commit();
    },

    // ---- Period Roster ----
    async getPeriodRoster(periodId) {
      await wait();
      requireRole("admin");
      find(db().periods, periodId, "รอบการประเมิน");
      const roster = db().periodRosters.find((item) => item.periodId === periodId) ?? null;
      return copy(roster);
    },
    async generatePeriodRoster(periodId) {
      await wait();
      const admin = requireRole("admin");
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      if (data.periodRosters.some((item) => item.periodId === periodId)) {
        throw new ServiceError("CONFLICT", "รอบนี้มีรายชื่อผู้มีสิทธิ์ประเมินแล้ว");
      }
      const entries: PeriodRosterEntry[] = data.employeeProfiles
        .filter(
          (profile) =>
            period.eligiblePersonnelCategories.includes(profile.personnelCategory) &&
            isActiveEmploymentStatus(profile.employmentStatus),
        )
        .map((profile) => ({
          userId: profile.userId,
          employeeId: profile.employeeId,
          fullName: profile.fullName,
          facultyId: profile.facultyId,
          facultyName: profile.facultyName,
          branchId: profile.branchId,
          branchName: profile.branchName,
          personnelCategory: profile.personnelCategory,
          included: true,
          source: "auto",
          adjustmentReason: "",
          adjustedBy: null,
          adjustedAt: null,
        }));
      const roster: PeriodRoster = {
        id: newId("ros"),
        periodId,
        status: "draft",
        generatedAt: iso(),
        generatedBy: admin.id,
        confirmedAt: null,
        confirmedBy: null,
        entries,
      };
      data.periodRosters.push(roster);
      audit("period", `สร้างรายชื่อผู้มีสิทธิ์ประเมินรอบ ${period.name} (${entries.length} คน)`, {
        action: "roster.generate",
        targetType: "period_roster",
        targetId: roster.id,
      });
      commit();
      return copy(roster);
    },
    async refreshPeriodRoster(periodId) {
      await wait();
      requireRole("admin");
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const roster = data.periodRosters.find((item) => item.periodId === periodId);
      if (!roster) throw new ServiceError("NOT_FOUND", "ไม่พบรายชื่อผู้มีสิทธิ์ประเมินของรอบนี้");
      if (roster.status === "confirmed") {
        throw new ServiceError("CONFLICT", "ยืนยันรายชื่อผู้มีสิทธิ์ประเมินแล้ว ไม่สามารถรีเฟรชได้");
      }
      const existingByUser = new Map(roster.entries.map((entry) => [entry.userId, entry]));
      const nextEntries: PeriodRosterEntry[] = [];
      const seenUsers = new Set<Id>();

      for (const profile of data.employeeProfiles) {
        const eligible =
          period.eligiblePersonnelCategories.includes(profile.personnelCategory) &&
          isActiveEmploymentStatus(profile.employmentStatus);
        const existing = existingByUser.get(profile.userId);
        if (existing) {
          const isAdjusted =
            existing.source === "manual" || !existing.included || existing.adjustmentReason !== "";
          if (isAdjusted || eligible) {
            nextEntries.push({
              ...existing,
              employeeId: profile.employeeId,
              fullName: profile.fullName,
              facultyId: profile.facultyId,
              facultyName: profile.facultyName,
              branchId: profile.branchId,
              branchName: profile.branchName,
              personnelCategory: profile.personnelCategory,
            });
            seenUsers.add(profile.userId);
          }
        } else if (eligible) {
          nextEntries.push({
            userId: profile.userId,
            employeeId: profile.employeeId,
            fullName: profile.fullName,
            facultyId: profile.facultyId,
            facultyName: profile.facultyName,
            branchId: profile.branchId,
            branchName: profile.branchName,
            personnelCategory: profile.personnelCategory,
            included: true,
            source: "auto",
            adjustmentReason: "",
            adjustedBy: null,
            adjustedAt: null,
          });
          seenUsers.add(profile.userId);
        }
      }
      for (const existing of roster.entries) {
        if (!seenUsers.has(existing.userId)) {
          const isAdjusted =
            existing.source === "manual" || !existing.included || existing.adjustmentReason !== "";
          if (isAdjusted) nextEntries.push(existing);
        }
      }
      roster.entries = nextEntries;
      audit("period", `รีเฟรชรายชื่อผู้มีสิทธิ์ประเมินรอบ ${period.name}`, {
        action: "roster.refresh",
        targetType: "period_roster",
        targetId: roster.id,
      });
      commit();
      return copy(roster);
    },
    async adjustPeriodRosterEntry(periodId, input) {
      await wait();
      const admin = requireRole("admin");
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const roster = data.periodRosters.find((item) => item.periodId === periodId);
      if (!roster) throw new ServiceError("NOT_FOUND", "ไม่พบรายชื่อผู้มีสิทธิ์ประเมินของรอบนี้");
      if (roster.status === "confirmed") {
        throw new ServiceError("CONFLICT", "ยืนยันรายชื่อผู้มีสิทธิ์ประเมินแล้ว ไม่สามารถแก้ไขได้");
      }
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (!reason) {
        throw new ServiceError("VALIDATION", "กรุณาระบุเหตุผลในการปรับรายชื่อ");
      }
      const profile = data.employeeProfiles.find((item) => item.userId === input.userId);
      if (!profile) {
        throw new ServiceError("NOT_FOUND", "ไม่พบโปรไฟล์บุคลากรที่ต้องการปรับรายชื่อ");
      }
      if (input.included) {
        if (!period.eligiblePersonnelCategories.includes(profile.personnelCategory)) {
          throw new ServiceError("VALIDATION", "กลุ่มบุคลากรนี้ไม่อยู่ในเกณฑ์ของรอบการประเมิน");
        }
        if (!isActiveEmploymentStatus(profile.employmentStatus)) {
          throw new ServiceError("VALIDATION", "บุคลากรไม่ได้อยู่ในสถานะปฏิบัติงาน");
        }
      }
      const nowIso = iso();
      const existingIndex = roster.entries.findIndex((item) => item.userId === input.userId);
      if (existingIndex >= 0) {
        const current = roster.entries[existingIndex]!;
        roster.entries[existingIndex] = {
          ...current,
          included: input.included,
          source: "manual",
          adjustmentReason: reason,
          adjustedBy: admin.id,
          adjustedAt: nowIso,
        };
      } else {
        roster.entries.push({
          userId: profile.userId,
          employeeId: profile.employeeId,
          fullName: profile.fullName,
          facultyId: profile.facultyId,
          facultyName: profile.facultyName,
          branchId: profile.branchId,
          branchName: profile.branchName,
          personnelCategory: profile.personnelCategory,
          included: input.included,
          source: "manual",
          adjustmentReason: reason,
          adjustedBy: admin.id,
          adjustedAt: nowIso,
        });
      }
      audit(
        "period",
        `${input.included ? "เพิ่ม" : "คัดออก"} ${profile.fullName} (${profile.userId}) ในรายชื่อรอบ ${period.name}: ${reason}`,
        {
          action: input.included ? "roster.include" : "roster.exclude",
          targetType: "period_roster",
          targetId: roster.id,
        },
      );
      commit();
      return copy(roster);
    },
    async confirmPeriodRoster(periodId) {
      await wait();
      const admin = requireRole("admin");
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const roster = data.periodRosters.find((item) => item.periodId === periodId);
      if (!roster) throw new ServiceError("NOT_FOUND", "ไม่พบรายชื่อผู้มีสิทธิ์ประเมินของรอบนี้");
      if (roster.status === "confirmed") {
        throw new ServiceError("CONFLICT", "ยืนยันรายชื่อผู้มีสิทธิ์ประเมินรอบนี้แล้ว");
      }
      const includedCount = roster.entries.filter((entry) => entry.included).length;
      if (includedCount === 0) {
        throw new ServiceError("VALIDATION", "ต้องมีผู้มีสิทธิ์ประเมินอย่างน้อย 1 คนก่อนยืนยันรายชื่อ");
      }
      roster.status = "confirmed";
      roster.confirmedAt = iso();
      roster.confirmedBy = admin.id;
      audit("period", `ยืนยันรายชื่อผู้มีสิทธิ์ประเมินรอบ ${period.name} (${includedCount} คน)`, {
        action: "roster.confirm",
        targetType: "period_roster",
        targetId: roster.id,
      });
      commit();
      return copy(roster);
    },

    // ---- Criteria versions ----
    async listVersions() {
      await wait();
      requireRole("admin");
      const data = db();
      return copy(data.versions)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((v) => ({
          ...v,
          nodeCount: data.nodes.filter((n) => n.versionId === v.id && n.status === "active").length,
          submissionCount: data.submissions.filter((s) => s.versionId === v.id).length,
          periods: data.periods
            .filter((p) => p.versionId === v.id)
            .map((p) => ({ id: p.id, name: p.name, status: p.status })),
          locked: isLocked(v.id),
        }));
    },
    async createVersion(input) {
      await wait();
      requireRole("admin");
      if (!isRecord(input)) throw new ServiceError("VALIDATION", "ข้อมูลฉบับเกณฑ์ไม่ถูกต้อง");
      assertNoForgedIdentity(input);
      if (
        typeof input["name"] !== "string" ||
        input["name"].trim().length === 0 ||
        typeof input["note"] !== "string" ||
        (input["basedOnVersionId"] !== null && typeof input["basedOnVersionId"] !== "string")
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลฉบับเกณฑ์ไม่ถูกต้อง");
      }
      const basedOnVersionId = input["basedOnVersionId"];
      if (basedOnVersionId !== null) {
        find(db().versions, basedOnVersionId, "ฉบับเกณฑ์ต้นแบบ");
      }
      const version = {
        id: newId("ver"),
        createdAt: iso(),
        name: input["name"].trim(),
        note: input["note"],
        basedOnVersionId,
      };
      db().versions.push(version);
      if (basedOnVersionId) {
        const source = versionNodes(basedOnVersionId).filter((n) => n.status === "active");
        const { nodes } = cloneNodes(source, () => newId("node"), { versionId: version.id });
        db().nodes.push(...nodes);
      }
      audit("criteria", `สร้างฉบับเกณฑ์ ${version.name}`, {
        action: "criteria.version_create",
        targetType: "version",
        targetId: version.id,
      });
      commit();
      return copy(version);
    },
    async updateVersion(id, input) {
      await wait();
      requireRole("admin");
      if (!isRecord(input)) throw new ServiceError("VALIDATION", "ข้อมูลฉบับเกณฑ์ไม่ถูกต้อง");
      assertNoForgedIdentity(input);
      if (
        typeof input["name"] !== "string" ||
        input["name"].trim().length === 0 ||
        typeof input["note"] !== "string"
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลฉบับเกณฑ์ไม่ถูกต้อง");
      }
      const version = find(db().versions, id, "ฉบับเกณฑ์");
      version.name = input["name"].trim();
      version.note = input["note"];
      audit("criteria", `แก้ไขฉบับเกณฑ์ ${version.name}`, {
        action: "criteria.version_update",
        targetType: "version",
        targetId: version.id,
      });
      commit();
      return copy(version);
    },
    async deleteVersion(id) {
      await wait();
      requireRole("admin");
      const version = find(db().versions, id, "ฉบับเกณฑ์");
      if (db().periods.some((p) => p.versionId === id)) {
        throw new ServiceError("CONFLICT", "ฉบับเกณฑ์นี้ถูกใช้กับรอบการประเมินอยู่ จึงลบไม่ได้");
      }
      db().versions = db().versions.filter((v) => v.id !== id);
      db().nodes = db().nodes.filter((n) => n.versionId !== id);
      audit("criteria", `ลบฉบับเกณฑ์ ${version.name}`, {
        action: "criteria.version_delete",
        targetType: "version",
        targetId: version.id,
      });
      commit();
    },

    // ---- Criteria ----
    async listNodes(versionId) {
      await wait();
      requireRole("admin");
      return copy(versionNodes(versionId));
    },
    async getNodeUsage(versionId) {
      await wait();
      requireRole("admin");
      const ids = new Set(versionNodes(versionId).map((n) => n.id));
      const usage: Record<Id, number> = {};
      for (const e of db().entries)
        if (ids.has(e.nodeId)) usage[e.nodeId] = (usage[e.nodeId] ?? 0) + 1;
      return usage;
    },
    async createNode(versionId, input) {
      await wait();
      assertEditable(versionId);
      find(db().versions, versionId, "ฉบับเกณฑ์");
      if (!isRecord(input)) throw new ServiceError("VALIDATION", "ข้อมูลเกณฑ์ไม่ถูกต้อง");
      assertNoForgedIdentity(input);
      if (
        typeof input["title"] !== "string" ||
        input["title"].trim().length === 0 ||
        (input["parentId"] !== null && typeof input["parentId"] !== "string")
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลเกณฑ์ไม่ถูกต้อง");
      }
      const parentId = input["parentId"];
      const title = input["title"].trim();
      const existingNodes = versionNodes(versionId);
      if (parentId !== null && !existingNodes.some((n) => n.id === parentId)) {
        throw new ServiceError("NOT_FOUND", "ไม่พบเกณฑ์หลักในฉบับเกณฑ์นี้");
      }
      const node = makeNode(versionId, parentId, title);
      if (parentId) node.acceptsEntries = true;
      const next = insertNode(existingNodes, node, parentId);
      replaceVersionNodes(versionId, next);
      audit("criteria", `เพิ่มเกณฑ์ "${title}"`, {
        action: "criteria.node_create",
        targetType: "node",
        targetId: node.id,
      });
      commit();
      return { nodes: copy(next), createdId: node.id };
    },
    async updateNode(id, patch) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      if (!isRecord(patch)) throw new ServiceError("VALIDATION", "ข้อมูลเกณฑ์ไม่ถูกต้อง");
      assertNoForgedIdentity(patch);
      const {
        id: _ignoredId,
        versionId: _ignoredVersionId,
        parentId: _ignoredParentId,
        order: _ignoredOrder,
        status: _ignoredStatus,
        ...safePatch
      } = copy(patch) as Record<string, unknown>;
      Object.assign(node, safePatch);
      commit();
      return copy(node);
    },
    async moveNode(id, parentId, index) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      let next: AssessmentNode[];
      try {
        next = moveNode(versionNodes(node.versionId), id, parentId, index);
      } catch (error) {
        throw new ServiceError(
          "VALIDATION",
          error instanceof Error ? error.message : "ย้ายเกณฑ์ไม่สำเร็จ",
        );
      }
      replaceVersionNodes(node.versionId, next);
      audit("criteria", `ย้ายเกณฑ์ "${node.title}"`, {
        action: "criteria.node_move",
        targetType: "node",
        targetId: node.id,
      });
      commit();
      return copy(next);
    },
    async duplicateNode(id) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      const result = duplicateSubtree(versionNodes(node.versionId), id, () => newId("node"));
      replaceVersionNodes(node.versionId, result.nodes);
      audit("criteria", `ทำสำเนาเกณฑ์ "${node.title}"`, {
        action: "criteria.node_duplicate",
        targetType: "node",
        targetId: node.id,
      });
      commit();
      return copy(result);
    },
    async removeNode(id) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      const all = versionNodes(node.versionId);
      const referenced = usageOf([id, ...descendantIds(all, id)]) > 0;
      const next = referenced ? setSubtreeStatus(all, id, "archived") : removeSubtree(all, id);
      replaceVersionNodes(node.versionId, next);
      audit("criteria", `${referenced ? "เก็บเกณฑ์เข้าคลัง" : "ลบเกณฑ์"} "${node.title}"`, {
        action: referenced ? "criteria.node_archive" : "criteria.node_delete",
        targetType: "node",
        targetId: node.id,
      });
      commit();
      return { nodes: copy(next), outcome: referenced ? "archived" : "deleted" };
    },
    async setNodeStatus(id, status) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      if (status !== "active" && status !== "archived") {
        throw new ServiceError("VALIDATION", "สถานะเกณฑ์ไม่ถูกต้อง");
      }
      const next = setSubtreeStatus(versionNodes(node.versionId), id, status);
      replaceVersionNodes(node.versionId, next);
      audit(
        "criteria",
        `${status === "archived" ? "เก็บเกณฑ์เข้าคลัง" : "นำเกณฑ์กลับมาใช้"} "${node.title}"`,
        {
          action: status === "archived" ? "criteria.node_archive" : "criteria.node_restore",
          targetType: "node",
          targetId: node.id,
        },
      );
      commit();
      return copy(next);
    },

    // ---- Submissions ----
    async listSubmissionSummaries(periodId) {
      await wait();
      requireRole("admin");
      const data = db();
      return data.submissions
        .filter((s) => s.periodId === periodId)
        .map((submission) => {
          const nodes = versionNodes(submission.versionId);
          const entries = data.entries.filter((e) => e.submissionId === submission.id);
          return copy({
            submission,
            user: find(data.users, submission.userId, "ผู้ใช้"),
            entryCount: entries.length,
            proposedTotal: grandTotal(nodes, computeTotals(nodes, entries, "proposed")),
            approvedTotal: grandTotal(nodes, computeTotals(nodes, entries, "approved")),
            pendingEntries: entries.filter((e) => e.review.decision === "pending").length,
          });
        });
    },
    async getSubmissionBundle(id) {
      await wait();
      requireRole("admin");
      const data = db();
      const submission = find(data.submissions, id, "แบบประเมิน");
      return copy({
        submission,
        user: find(data.users, submission.userId, "ผู้ใช้"),
        period: find(data.periods, submission.periodId, "รอบการประเมิน"),
        version: find(data.versions, submission.versionId, "ฉบับเกณฑ์"),
        nodes: versionNodes(submission.versionId),
        entries: data.entries
          .filter((e) => e.submissionId === id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        history: data.reviewEvents
          .filter((e) => e.submissionId === id)
          .sort((a, b) => a.at.localeCompare(b.at)),
        evidenceAssessments: data.evidenceAssessments.filter((item) => item.submissionId === id),
      });
    },
    async getPersonnelWorkloadView(id): Promise<PersonnelWorkloadView> {
      await wait();
      const personnel = requireRole("personnel");
      const data = db();
      const submission = find(data.submissions, id, "แบบประเมิน");
      if (submission.userId !== personnel.id) {
        throw new ServiceError("FORBIDDEN", "ท่านดูได้เฉพาะภาระงานของตนเอง");
      }
      const entries = data.entries.filter((entry) => entry.submissionId === id);
      const participationById = new Map(
        (persistedCache?.workloadEntries ?? []).map((entry) => [
          entry.id,
          entry.participationFacts,
        ]),
      );
      const nodes: PersonnelWorkloadCriterion[] = versionNodes(submission.versionId).map(
        ({ scoring: _scoring, notes, ...node }) => ({
          ...node,
          notes: {
            instructions: notes.instructions,
            notes: notes.notes,
            validity: notes.validity,
            explanation: notes.explanation,
          },
          fields: node.fields.filter(
            (field): field is PersonnelWorkloadField => field.type !== "score",
          ),
        }),
      );
      const revisionRequests =
        submission.status === "revision_required"
          ? entries
              .filter((entry) => entry.review.decision === "revision")
              .map((entry) => ({
                entryId: entry.id,
                reason: entry.review.comment,
                requestedAt: entry.review.decidedAt,
                cycle: Math.max(
                  1,
                  ...data.assessments
                    .filter((assessment) => assessment.workloadEntryId === entry.id)
                    .map((assessment) => assessment.cycle),
                ),
              }))
          : [];
      const activeAttachmentIds = new Set(
        entries.flatMap((entry) => entry.attachments.map((attachment) => attachment.id)),
      );
      const latestEvidenceAssessments = new Map<
        Id,
        PersonnelWorkloadView["evidenceAssessments"][number] & { cycle: number }
      >();
      for (const assessment of data.evidenceAssessments) {
        if (assessment.submissionId !== id || !activeAttachmentIds.has(assessment.attachmentId))
          continue;
        const previous = latestEvidenceAssessments.get(assessment.attachmentId);
        if (!previous || assessment.cycle > previous.cycle) {
          latestEvidenceAssessments.set(assessment.attachmentId, {
            attachmentId: assessment.attachmentId,
            status: assessment.status,
            reason:
              assessment.status === "rejected" || assessment.status === "revision"
                ? assessment.reason
                : "",
            cycle: assessment.cycle,
          });
        }
      }
      return copy({
        submission,
        period: find(data.periods, submission.periodId, "รอบการประเมิน"),
        version: find(data.versions, submission.versionId, "ฉบับเกณฑ์"),
        nodes,
        entries: entries.map((entry) =>
          workloadDataFromEntry(
            entry,
            data.workloadFacts[entry.id] ?? participationById.get(entry.id) ?? {},
          ),
        ),
        revisionRequests,
        evidenceAssessments: [...latestEvidenceAssessments.values()].map(
          ({ attachmentId, status, reason }) => ({ attachmentId, status, reason }),
        ),
      });
    },
    async getMyPublishedResult(periodId): Promise<PersonnelPublishedResult | null> {
      await wait();
      const personnel = requireRole("personnel");
      const data = db();
      let period = find(data.periods, periodId, "รอบการประเมิน");
      const stored = deps.kv.get(MOCK_DB_KEY);
      if (stored !== null) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(stored) as unknown;
        } catch {
          throw new MockDbMigrationError("อ่านข้อมูลที่บันทึกไว้ไม่ได้ (JSON ไม่ถูกต้อง) ข้อมูลเดิมยังไม่ถูกแก้ไข");
        }
        const latest = migrateMockDb(parsed);
        period = find(latest.periods, periodId, "รอบการประเมิน");
      }
      if (period.publishedAt === null) {
        throw new ServiceError("CONFLICT", "ผลการประเมินรอบนี้ยังไม่ได้เผยแพร่");
      }
      const submission = data.submissions.find(
        (item) => item.periodId === periodId && item.userId === personnel.id,
      );
      if (!submission || submission.status !== "approved") return null;
      const nodes = versionNodes(submission.versionId);
      const nodeById = new Map(nodes.map((node) => [node.id, node]));
      const entries = data.entries.filter((entry) => entry.submissionId === submission.id);
      const approvedEntries = entries.filter((entry) => entry.review.decision === "approved");
      const totals = computeTotals(nodes, entries, "approved");
      return copy({
        period: { id: period.id, name: period.name, publishedAt: period.publishedAt },
        submissionId: submission.id,
        items: approvedEntries.map((entry) => ({
          entryId: entry.id,
          nodeId: entry.nodeId,
          criterionTitle: nodeById.get(entry.nodeId)?.title ?? "",
          score: entryScore(entry, "approved"),
          maxScore: (() => {
            const node = nodeById.get(entry.nodeId);
            const maximum = node ? maximumEntryScore(node) : null;
            return maximum !== null && Number.isFinite(maximum)
              ? Math.round(maximum * 100) / 100
              : null;
          })(),
        })),
        totalScore: grandTotal(nodes, totals),
        totalMaxScore: maximumConfiguredScore(nodes),
      });
    },
    async getAdminAssessmentView(id): Promise<AdminAssessmentView> {
      await wait();
      requireRole("admin");
      const data = db();
      const submission = find(data.submissions, id, "แบบประเมิน");
      const entries = data.entries.filter((entry) => entry.submissionId === id);
      const participationById = new Map(
        (persistedCache?.workloadEntries ?? []).map((entry) => [
          entry.id,
          entry.participationFacts,
        ]),
      );
      return copy({
        submission,
        user: find(data.users, submission.userId, "ผู้ใช้"),
        period: find(data.periods, submission.periodId, "รอบการประเมิน"),
        version: find(data.versions, submission.versionId, "ฉบับเกณฑ์"),
        nodes: versionNodes(submission.versionId),
        entries: entries.map((entry) =>
          workloadDataFromEntry(
            entry,
            data.workloadFacts[entry.id] ?? participationById.get(entry.id) ?? {},
          ),
        ),
        archivedEntries: data.archivedWorkloadEntries.filter((entry) => entry.submissionId === id),
        historicalAttachments: data.archivedAttachments.filter((item) => item.submissionId === id),
        assessments: data.assessments.filter((item) => item.submissionId === id),
        evidenceAssessments: data.evidenceAssessments.filter((item) => item.submissionId === id),
        history: data.reviewEvents
          .filter((event) => event.submissionId === id)
          .sort((a, b) => a.at.localeCompare(b.at)),
        legacyHistory: data.legacyAssessmentSnapshots.filter((item) => item.submissionId === id),
      });
    },
    async getOrCreateSubmission(userId, periodId) {
      await wait();
      const personnel = requireRole("personnel");
      if (userId !== personnel.id)
        throw new ServiceError("FORBIDDEN", "ท่านสร้างได้เฉพาะแบบประเมินของตนเอง");
      const data = db();
      const period = find(data.periods, periodId, "รอบการประเมิน");
      const existing = data.submissions.find((s) => s.userId === userId && s.periodId === periodId);
      if (existing) return copy(existing);
      if (!isPeriodOpenForPersonnelWrites(period.status))
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้ไม่ได้เปิดให้กรอกข้อมูล");
      const roster = data.periodRosters.find((item) => item.periodId === periodId);
      if (roster) {
        if (roster.status !== "confirmed") {
          throw new ServiceError("FORBIDDEN", "รายชื่อผู้มีสิทธิ์ประเมินของรอบนี้ยังไม่ได้รับการยืนยัน");
        }
        const entry = roster.entries.find((item) => item.userId === userId);
        if (
          !entry ||
          !entry.included ||
          !period.eligiblePersonnelCategories.includes(entry.personnelCategory)
        ) {
          throw new ServiceError("FORBIDDEN", "ท่านไม่อยู่ในรายชื่อผู้มีสิทธิ์ประเมินของรอบนี้");
        }
      } else {
        const profile = data.employeeProfiles.find((item) => item.userId === userId);
        if (!profile || !period.eligiblePersonnelCategories.includes(profile.personnelCategory)) {
          throw new ServiceError("FORBIDDEN", "กลุ่มบุคลากรของท่านไม่มีสิทธิ์ประเมินในรอบนี้");
        }
      }
      // The criteria version is fixed on the submission at creation time.
      const submission = {
        id: newId("sub"),
        periodId,
        versionId: period.versionId,
        userId,
        assessmentProfileSnapshot: null,
        status: "draft" as const,
        submittedAt: null,
        updatedAt: iso(),
      };
      data.submissions.push(submission);
      audit("submission", `สร้างร่างแบบประเมินในรอบ ${period.name}`, {
        action: "submission.create_draft",
        targetType: "submission",
        targetId: submission.id,
      });
      commit();
      return copy(submission);
    },
    async listMySubmissions(userId) {
      await wait();
      const me = actor();
      if (me.role === "personnel" && userId !== me.id) {
        throw new ServiceError("FORBIDDEN", "ท่านดูได้เฉพาะแบบประเมินของตนเอง");
      }
      return copy(db().submissions.filter((s) => s.userId === userId));
    },
    async submitSubmission(id) {
      await wait();
      const personnel = requireRole("personnel");
      const data = db();
      const { submission, period } = validateSubmissionContext(id);
      if (submission.userId !== personnel.id)
        throw new ServiceError("FORBIDDEN", "ท่านส่งได้เฉพาะแบบประเมินของตนเอง");
      const roster = data.periodRosters.find((item) => item.periodId === period.id);
      if (roster) {
        if (roster.status !== "confirmed") {
          throw new ServiceError("FORBIDDEN", "รายชื่อผู้มีสิทธิ์ประเมินของรอบนี้ยังไม่ได้รับการยืนยัน");
        }
        const rosterEntry = roster.entries.find((item) => item.userId === personnel.id);
        if (
          !rosterEntry ||
          !rosterEntry.included ||
          !period.eligiblePersonnelCategories.includes(rosterEntry.personnelCategory)
        ) {
          throw new ServiceError("FORBIDDEN", "ท่านไม่อยู่ในรายชื่อผู้มีสิทธิ์ประเมินของรอบนี้");
        }
      }
      if (!isPeriodOpenForPersonnelWrites(period.status)) {
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้ไม่ได้เปิดรับข้อมูล จึงส่งแบบประเมินไม่ได้");
      }
      const entries = data.entries.filter((e) => e.submissionId === id);
      if (entries.length === 0)
        throw new ServiceError("VALIDATION", "กรุณาเพิ่มรายการภาระงานอย่างน้อย 1 รายการก่อนส่ง");
      const incomplete = entries.filter((e) => {
        const node = find(data.nodes, e.nodeId, "เกณฑ์");
        if (node.versionId !== submission.versionId) {
          throw new ServiceError("VALIDATION", "เกณฑ์ไม่ตรงกับฉบับของแบบประเมิน");
        }
        return validateWorkloadEntry(node, e).count > 0;
      });
      if (incomplete.length > 0) {
        throw new ServiceError("VALIDATION", `ยังมี ${incomplete.length} รายการที่กรอกข้อมูลไม่ครบ`);
      }
      const from = submission.status;
      const firstSubmission = from === "draft" && submission.submittedAt === null;
      let to;
      try {
        to = statusAfterSubmit(from);
      } catch (error) {
        throw new ServiceError("CONFLICT", error instanceof Error ? error.message : "ส่งไม่สำเร็จ");
      }
      let firstSnapshot = submission.assessmentProfileSnapshot ?? null;
      if (firstSubmission && !submission.assessmentProfileSnapshot) {
        const profile = data.employeeProfiles.find((item) => item.userId === submission.userId);
        if (!profile) throw new ServiceError("NOT_FOUND", "ไม่พบโปรไฟล์บุคลากรสำหรับบันทึกข้อมูลรอบนี้");
        firstSnapshot = {
          position: profile.position,
          facultyOrUnit: profile.facultyOrUnit,
          facultyId: profile.facultyId,
          facultyName: profile.facultyName,
          branchId: profile.branchId,
          branchName: profile.branchName,
          personnelCategory: profile.personnelCategory,
        };
      }
      submission.status = to;
      submission.assessmentProfileSnapshot = firstSnapshot;
      submission.submittedAt = iso();
      submission.updatedAt = iso();
      // Entries the reviewer sent back return to the review queue; unaffected entries retain their review state.
      for (const e of entries) if (e.review.decision === "revision") e.review.decision = "pending";
      pushEvent({ submissionId: id, kind: "status", fromStatus: from, toStatus: to });
      audit(
        "submission",
        to === "resubmitted"
          ? `ส่งแบบประเมินฉบับแก้ไข (${period.name})`
          : `ส่งแบบประเมิน (${period.name})`,
        {
          action: to === "resubmitted" ? "submission.resubmit" : "submission.submit",
          targetType: "submission",
          targetId: id,
        },
      );
      commit();
      return copy(submission);
    },

    // ---- Workload entries ----
    async createEntry(submissionId, nodeId) {
      await wait();
      const personnel = requireRole("personnel");
      const data = db();
      const { submission, period } = validateSubmissionContext(submissionId);
      if (submission.userId !== personnel.id)
        throw new ServiceError("FORBIDDEN", "ท่านแก้ไขได้เฉพาะแบบประเมินของตนเอง");
      if (!isPeriodOpenForPersonnelWrites(period.status)) {
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้ไม่ได้เปิดรับข้อมูล จึงแก้ไขไม่ได้");
      }
      if (!canCreateEntryInSubmission(submission.status)) {
        throw new ServiceError("CONFLICT", "เพิ่มรายการใหม่ได้เฉพาะเมื่อแบบประเมินอยู่ในสถานะฉบับร่าง");
      }
      const node = find(data.nodes, nodeId, "เกณฑ์");
      if (
        node.versionId !== submission.versionId ||
        node.status !== "active" ||
        !node.acceptsEntries
      ) {
        throw new ServiceError("VALIDATION", "เกณฑ์นี้ไม่เปิดให้บันทึกภาระงาน");
      }
      if (
        !node.allowMultipleEntries &&
        data.entries.some((e) => e.submissionId === submissionId && e.nodeId === nodeId)
      ) {
        throw new ServiceError("CONFLICT", "เกณฑ์นี้บันทึกได้เพียง 1 รายการ");
      }
      const values: WorkEntry["values"] = {};
      for (const f of node.fields) {
        if (!f.defaultValue) continue;
        if (f.type === "number" || f.type === "score") {
          const parsed = Number(f.defaultValue);
          if (Number.isFinite(parsed)) values[f.id] = parsed;
        } else if (f.type === "checkbox") values[f.id] = f.defaultValue === "true";
        else if (["text", "textarea", "notes", "url", "date"].includes(f.type))
          values[f.id] = f.defaultValue;
        else if (f.type === "select" || f.type === "radio") {
          const match = f.options.find((o) => o.label === f.defaultValue);
          if (match) values[f.id] = match.id;
        }
      }
      const scoreInput = { optionId: null, contributorRole: null, manual: null };
      const entry: WorkEntry = {
        id: newId("ent"),
        submissionId,
        nodeId,
        values,
        scoreInput,
        proposedScore: computeEntryScore(node.scoring, { values, scoreInput }),
        note: "",
        attachments: [],
        review: pendingReview(),
        createdAt: iso(),
        updatedAt: iso(),
      };
      data.entries.push(entry);
      data.workloadFacts[entry.id] = {};
      touch(entry, submissionId);
      audit("submission", `เพิ่มรายการภาระงาน ${node.title} (${entry.id})`, {
        action: "submission.create_entry",
        targetType: "entry",
        targetId: entry.id,
      });
      commit();
      return workloadDataFromEntry(entry);
    },
    async updateEntry(id, patch) {
      await wait();
      const { entry, submission, node } = editableEntry(id);
      const rawPatch: unknown = patch;
      if (!isRecord(rawPatch)) {
        throw new ServiceError("VALIDATION", "ข้อมูลรายการภาระงานไม่ถูกต้อง");
      }
      assertNoForgedIdentity(rawPatch, submission.userId);
      for (const key of [
        "scoreInput",
        "proposedScore",
        "review",
        "approvedScore",
        "decidedAt",
      ] as const) {
        if (key in rawPatch && rawPatch[key] !== undefined) {
          throw new ServiceError("FORBIDDEN", "บุคลากรไม่สามารถกำหนดหรือปรับคะแนนหรือผลการประเมิน");
        }
      }
      if (
        ("id" in rawPatch && rawPatch["id"] !== undefined && rawPatch["id"] !== entry.id) ||
        ("submissionId" in rawPatch &&
          rawPatch["submissionId"] !== undefined &&
          rawPatch["submissionId"] !== entry.submissionId) ||
        ("nodeId" in rawPatch &&
          rawPatch["nodeId"] !== undefined &&
          rawPatch["nodeId"] !== entry.nodeId)
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลอ้างอิงของรายการภาระงานไม่ตรงกัน");
      }
      if (patch.note !== undefined && typeof patch.note !== "string") {
        throw new ServiceError("VALIDATION", "หมายเหตุไม่ถูกต้อง");
      }

      if (patch.values !== undefined) {
        const rawValues: unknown = patch.values;
        if (!isRecord(rawValues)) {
          throw new ServiceError("VALIDATION", "ข้อมูลช่องกรอกไม่ถูกต้อง");
        }
        const fieldById = new Map(node.fields.map((field) => [field.id, field]));
        const nextValues = { ...entry.values };

        for (const fieldId of Object.keys(patch.values)) {
          const field = fieldById.get(fieldId);
          if (!field) {
            throw new ServiceError("VALIDATION", "พบข้อมูลช่องกรอกที่ไม่อยู่ในเกณฑ์การประเมิน");
          }

          if (
            field.type === "score" &&
            (fieldId in entry.values
              ? patch.values[fieldId] !== entry.values[fieldId]
              : patch.values[fieldId] !== undefined)
          ) {
            throw new ServiceError("FORBIDDEN", "บุคลากรไม่สามารถแก้ไขช่องคะแนนการประเมิน");
          }
          const val = patch.values[fieldId];
          if (val === undefined) {
            delete nextValues[fieldId];
            continue;
          }
          if (field.type !== "score") {
            const fieldError = validateFieldInput(field, val);
            if (fieldError) {
              throw new ServiceError("VALIDATION", fieldError);
            }
          }
          nextValues[fieldId] = copy(val);
        }

        entry.values = nextValues;
      }
      if (patch.note !== undefined) entry.note = patch.note;

      entry.proposedScore = computeEntryScore(node.scoring, entry);
      touch(entry, submission.id);
      const isCorrection = submission.status === "revision_required";
      audit(
        "submission",
        isCorrection ? `แก้ไขรายการภาระงานที่ส่งกลับ (${entry.id})` : `บันทึกรายการภาระงาน (${entry.id})`,
        {
          action: isCorrection ? "submission.correct_entry" : "submission.update_entry",
          targetType: "entry",
          targetId: entry.id,
        },
      );
      commit();

      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },

    async deleteEntry(id) {
      await wait();
      const { entry, submission } = editableEntry(id);
      const data = db();
      data.archivedWorkloadEntries.push(
        workloadDataFromEntry(entry, data.workloadFacts[entry.id] ?? {}),
      );
      data.entries = data.entries.filter((item) => item.id !== id);
      delete data.workloadFacts[id];
      find(data.submissions, submission.id, "แบบประเมิน").updatedAt = iso();
      const isCorrection = submission.status === "revision_required";
      audit(
        "submission",
        isCorrection ? `ลบรายการภาระงานที่ส่งกลับ (${entry.id})` : `ลบรายการภาระงาน (${entry.id})`,
        {
          action: isCorrection ? "submission.correct_delete_entry" : "submission.delete_entry",
          targetType: "entry",
          targetId: entry.id,
        },
      );
      commit();
    },

    // ---- Attachments ----
    async addAttachment(entryId, slotId, file, onProgress) {
      const { entry, submission, node } = editableEntry(entryId);
      if (
        !file ||
        typeof file.name !== "string" ||
        file.name.trim().length === 0 ||
        typeof file.size !== "number" ||
        !Number.isFinite(file.size) ||
        file.size < 0
      ) {
        throw new ServiceError("VALIDATION", "ไฟล์แนบไม่ถูกต้อง");
      }
      const requirement = node.evidence.find((r) => r.id === slotId);
      const field = node.fields.find((f) => f.id === slotId && isFileField(f.type));
      if (!requirement && !field) throw new ServiceError("NOT_FOUND", "ไม่พบช่องแนบไฟล์นี้");
      const rule = requirement
        ? { ...evidenceRule(requirement), multiple: requirement.multiple }
        : field
          ? fileRuleForField(field)
          : null;
      if (!rule) throw new ServiceError("NOT_FOUND", "ไม่พบช่องแนบไฟล์นี้");
      const problem = validateFile(file, rule);
      if (problem) throw new ServiceError("VALIDATION", problem);
      for (const step of [15, 40, 65, 90]) {
        onProgress?.(step);
        if (delay > 0) await new Promise<void>((r) => setTimeout(r, delay));
      }
      const attachment = {
        id: newId("att"),
        slotId,
        name: file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
        description: "",
        inlineUrl: null,
        uploadedAt: iso(),
      };
      await deps.files.put(attachment.id, file);
      if (!rule.multiple) {
        for (const old of entry.attachments.filter((a) => a.slotId === slotId))
          archiveAttachment(entry, old);
        entry.attachments = entry.attachments.filter((a) => a.slotId !== slotId);
      }
      entry.attachments.push(attachment);
      touch(entry, submission.id);
      const isCorrection = submission.status === "revision_required";
      audit(
        "submission",
        isCorrection ? `แนบหลักฐานแก้ไขรายการ (${entry.id})` : `แนบหลักฐานรายการ (${entry.id})`,
        {
          action: isCorrection ? "submission.correct_attachment" : "submission.add_attachment",
          targetType: "attachment",
          targetId: attachment.id,
        },
      );
      commit();
      onProgress?.(100);
      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },
    async updateAttachment(entryId, attachmentId, description) {
      await wait();
      if (typeof description !== "string") {
        throw new ServiceError("VALIDATION", "คำอธิบายไฟล์ไม่ถูกต้อง");
      }
      const { entry, submission } = editableEntry(entryId);
      const attachment = find(entry.attachments, attachmentId, "ไฟล์แนบ");
      attachment.description = description;
      touch(entry, submission.id);
      const isCorrection = submission.status === "revision_required";
      audit(
        "submission",
        isCorrection
          ? `แก้ไขคำอธิบายหลักฐานที่ส่งกลับ (${attachment.id})`
          : `แก้ไขคำอธิบายหลักฐาน (${attachment.id})`,
        {
          action: isCorrection
            ? "submission.correct_attachment_description"
            : "submission.update_attachment",
          targetType: "attachment",
          targetId: attachment.id,
        },
      );
      commit();
      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },
    async removeAttachment(entryId, attachmentId) {
      await wait();
      const { entry, submission } = editableEntry(entryId);
      const attachment = find(entry.attachments, attachmentId, "ไฟล์แนบ");
      archiveAttachment(entry, attachment);
      entry.attachments = entry.attachments.filter((a) => a.id !== attachmentId);
      touch(entry, submission.id);
      const isCorrection = submission.status === "revision_required";
      audit(
        "submission",
        isCorrection
          ? `ลบหลักฐานของรายการที่ส่งกลับ (${attachment.id})`
          : `ลบหลักฐานของรายการ (${attachment.id})`,
        {
          action: isCorrection
            ? "submission.correct_remove_attachment"
            : "submission.remove_attachment",
          targetType: "attachment",
          targetId: attachment.id,
        },
      );
      commit();
      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },
    async getAttachmentUrl(attachment) {
      const me = actor();
      if (!isRecord(attachment) || typeof attachment["id"] !== "string" || !attachment["id"]) {
        throw new ServiceError("VALIDATION", "ข้อมูลไฟล์แนบไม่ถูกต้อง");
      }
      const data = db();
      const entry = data.entries.find((item) =>
        item.attachments.some((file) => file.id === attachment.id),
      );
      const archivedEntry = data.archivedWorkloadEntries.find((item) =>
        item.attachments.some((file) => file.id === attachment.id),
      );
      const historicalAttachment = data.archivedAttachments.find(
        (item) => item.attachment.id === attachment.id,
      );
      const ownerEntry = entry ?? archivedEntry;
      const submissionId = ownerEntry?.submissionId ?? historicalAttachment?.submissionId;
      if (!submissionId) throw new ServiceError("NOT_FOUND", "ไม่พบไฟล์แนบ");
      const submission = find(data.submissions, submissionId, "แบบประเมิน");
      if (me.role === "personnel" && (submission.userId !== me.id || !entry)) {
        throw new ServiceError("FORBIDDEN", "ท่านดูได้เฉพาะหลักฐานปัจจุบันของตนเอง");
      }
      const storedAttachment =
        entry?.attachments.find((file) => file.id === attachment.id) ??
        archivedEntry?.attachments.find((file) => file.id === attachment.id) ??
        historicalAttachment?.attachment;
      if (!storedAttachment) throw new ServiceError("NOT_FOUND", "ไม่พบไฟล์แนบ");
      if (storedAttachment.inlineUrl) return storedAttachment.inlineUrl;
      const blob = await deps.files.get(attachment.id);
      return blob ? URL.createObjectURL(blob) : null;
    },

    // ---- Review ----
    async applyReviewAction(submissionId, action, comment) {
      await wait();
      requireRole("admin");
      if (!["start", "request_revision", "approve", "reject"].includes(action)) {
        throw new ServiceError("VALIDATION", "คำสั่งการตรวจไม่ถูกต้อง");
      }
      if (typeof comment !== "string") {
        throw new ServiceError("VALIDATION", "ความเห็นไม่ถูกต้อง");
      }
      const data = db();
      const { submission } = validateSubmissionContext(submissionId);
      const entries = data.entries.filter((e) => e.submissionId === submissionId);
      if (
        action === "approve" &&
        entries.some((e) => e.review.decision === "pending" || e.review.decision === "revision")
      ) {
        throw new ServiceError(
          "VALIDATION",
          "กรุณาตรวจให้ครบทุกรายการ (อนุมัติหรือไม่อนุมัติ) ก่อนอนุมัติแบบประเมิน",
        );
      }
      if (
        action === "request_revision" &&
        !comment.trim() &&
        !entries.some((e) => e.review.decision === "revision")
      ) {
        throw new ServiceError(
          "VALIDATION",
          'กรุณาระบุสิ่งที่ต้องแก้ไข หรือทำเครื่องหมาย "ให้แก้ไข" อย่างน้อย 1 รายการ',
        );
      }
      if (action === "reject" && !comment.trim()) {
        throw new ServiceError("VALIDATION", "กรุณาระบุเหตุผลที่ไม่อนุมัติ");
      }
      const from = submission.status;
      let to;
      try {
        to = applyReviewAction(from, action);
      } catch (error) {
        throw new ServiceError(
          "CONFLICT",
          error instanceof Error ? error.message : "ดำเนินการไม่สำเร็จ",
        );
      }
      submission.status = to;
      submission.updatedAt = iso();
      pushEvent({
        submissionId,
        kind: "status",
        fromStatus: from,
        toStatus: to,
        comment: comment.trim(),
      });
      const who = userName(submission.userId);
      const text = {
        start: "เริ่มตรวจแบบประเมินของ",
        request_revision: "ขอให้แก้ไขแบบประเมินของ",
        approve: "อนุมัติแบบประเมินของ",
        reject: "ไม่อนุมัติแบบประเมินของ",
      }[action];
      audit("review", `${text} ${who}`, {
        action: `review.${action}`,
        targetType: "submission",
        targetId: submissionId,
      });
      commit();
      return copy(submission);
    },
    async reviewEntry(entryId, input) {
      await wait();
      const reviewer = requireRole("admin");
      if (!isRecord(input)) {
        throw new ServiceError("VALIDATION", "ข้อมูลผลการตรวจไม่ถูกต้อง");
      }
      if ("role" in input && input["role"] !== undefined) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุบทบาทผู้ใช้งานในคำขอได้");
      }
      if ("actorId" in input && input["actorId"] !== undefined) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ดำเนินการแทนระบบได้");
      }
      if (
        "reviewerId" in input &&
        input["reviewerId"] !== undefined &&
        input["reviewerId"] !== reviewer.id
      ) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ตรวจแทนระบบได้");
      }
      const validDecisions: EntryDecision[] = ["pending", "approved", "rejected", "revision"];
      if (
        typeof input["decision"] !== "string" ||
        !validDecisions.includes(input["decision"] as EntryDecision) ||
        typeof input["comment"] !== "string" ||
        (input["approvedScore"] !== null && typeof input["approvedScore"] !== "number")
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลผลการตรวจไม่ถูกต้อง");
      }
      const data = db();
      const entry = find(data.entries, entryId, "รายการภาระงาน");
      const { submission, period } = validateSubmissionContext(entry.submissionId);
      const node = find(data.nodes, entry.nodeId, "เกณฑ์");
      if (node.versionId !== submission.versionId) {
        throw new ServiceError("VALIDATION", "เกณฑ์ไม่ตรงกับฉบับของแบบประเมิน");
      }
      if (
        ("submissionId" in input &&
          input["submissionId"] !== undefined &&
          input["submissionId"] !== submission.id) ||
        ("periodId" in input &&
          input["periodId"] !== undefined &&
          input["periodId"] !== period.id) ||
        ("userId" in input &&
          input["userId"] !== undefined &&
          input["userId"] !== submission.userId) ||
        ("entryId" in input && input["entryId"] !== undefined && input["entryId"] !== entry.id) ||
        ("nodeId" in input && input["nodeId"] !== undefined && input["nodeId"] !== entry.nodeId)
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลอ้างอิงข้ามแบบประเมินหรือข้ามรายการไม่ถูกต้อง");
      }
      if (!canReviewEntries(submission.status)) {
        throw new ServiceError("CONFLICT", "แบบประเมินนี้ไม่อยู่ในขั้นตอนตรวจสอบ");
      }
      const scoreError = validateApprovedScore(node, input.approvedScore, input.decision);
      if (scoreError) {
        throw new ServiceError("VALIDATION", scoreError);
      }
      if (
        (input.decision === "rejected" || input.decision === "revision") &&
        !input.comment.trim()
      ) {
        throw new ServiceError("VALIDATION", "กรุณาระบุเหตุผลหรือสิ่งที่ต้องแก้ไข");
      }
      if (submission.status !== "under_review") {
        pushEvent({
          submissionId: submission.id,
          kind: "status",
          fromStatus: submission.status,
          toStatus: "under_review",
        });
        submission.status = "under_review";
      }
      const before = entry.review;
      const previousScore = before.approvedScore ?? entry.proposedScore;
      const newScore = input.approvedScore ?? entry.proposedScore;
      // The proposed score and submitted values are never touched here.
      entry.review = {
        decision: input.decision,
        approvedScore: input.approvedScore,
        comment: input.comment.trim(),
        reviewerId: reviewer.id,
        decidedAt: iso(),
      };
      if (previousScore !== newScore) {
        pushEvent({
          submissionId: submission.id,
          entryId,
          kind: "score_adjusted",
          previousScore,
          newScore,
          comment: input.comment.trim(),
        });
      }
      if (before.decision !== input.decision || before.comment !== input.comment.trim()) {
        pushEvent({
          submissionId: submission.id,
          entryId,
          kind: "entry_decision",
          decision: input.decision,
          comment: input.comment.trim(),
        });
      }
      submission.updatedAt = iso();
      audit(
        "review",
        previousScore !== newScore
          ? `ปรับคะแนนรายการ ${entry.id} (${previousScore} → ${newScore})`
          : `ประเมินรายการ ${entry.id} (${input.decision})`,
        {
          action: previousScore !== newScore ? "review.score_entry" : "review.decide_entry",
          targetType: "entry",
          targetId: entry.id,
        },
      );
      commit();
      return copy(entry);
    },
    async reviewEvidence(input: EvidenceReviewInput) {
      await wait();
      const reviewer = requireRole("admin");
      if (!isRecord(input)) {
        throw new ServiceError("VALIDATION", "ข้อมูลการตรวจหลักฐานไม่ถูกต้อง");
      }
      if ("role" in input && input["role"] !== undefined) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุบทบาทผู้ใช้งานในคำขอได้");
      }
      if ("actorId" in input && input["actorId"] !== undefined) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ดำเนินการแทนระบบได้");
      }
      if (
        "reviewerId" in input &&
        input["reviewerId"] !== undefined &&
        input["reviewerId"] !== reviewer.id
      ) {
        throw new ServiceError("FORBIDDEN", "ไม่สามารถระบุผู้ตรวจแทนระบบได้");
      }
      const validStatuses: EvidenceAssessmentStatus[] = [
        "pending",
        "verified",
        "rejected",
        "revision",
      ];
      if (
        typeof input["submissionId"] !== "string" ||
        input["submissionId"].trim().length === 0 ||
        typeof input["entryId"] !== "string" ||
        input["entryId"].trim().length === 0 ||
        typeof input["attachmentId"] !== "string" ||
        input["attachmentId"].trim().length === 0 ||
        typeof input["status"] !== "string" ||
        !validStatuses.includes(input["status"] as EvidenceAssessmentStatus) ||
        typeof input["reason"] !== "string"
      ) {
        throw new ServiceError("VALIDATION", "ข้อมูลการตรวจหลักฐานไม่ถูกต้อง");
      }
      if ((input.status === "rejected" || input.status === "revision") && !input.reason.trim()) {
        throw new ServiceError("VALIDATION", "กรุณาระบุเหตุผลหรือสิ่งที่ต้องแก้ไข");
      }
      const data = db();
      const { submission } = validateSubmissionContext(input.submissionId);
      const entry = find(data.entries, input.entryId, "รายการภาระงาน");
      if (entry.submissionId !== submission.id) {
        throw new ServiceError("VALIDATION", "รายการภาระงานนี้ไม่ได้อยู่ในแบบประเมินที่ระบุ");
      }
      const node = find(data.nodes, entry.nodeId, "เกณฑ์");
      if (node.versionId !== submission.versionId) {
        throw new ServiceError("VALIDATION", "เกณฑ์ไม่ตรงกับฉบับของแบบประเมิน");
      }
      if (!canReviewEntries(submission.status)) {
        throw new ServiceError("CONFLICT", "แบบประเมินนี้ไม่อยู่ในขั้นตอนตรวจสอบ");
      }
      const attachment = entry.attachments.find((item) => item.id === input.attachmentId);
      if (!attachment) {
        const existsElsewhere =
          data.entries.some((item) =>
            item.attachments.some((file) => file.id === input.attachmentId),
          ) ||
          data.archivedWorkloadEntries.some((item) =>
            item.attachments.some((file) => file.id === input.attachmentId),
          ) ||
          data.archivedAttachments.some((item) => item.attachment.id === input.attachmentId);
        throw new ServiceError(
          existsElsewhere ? "VALIDATION" : "NOT_FOUND",
          existsElsewhere ? "ไฟล์หลักฐานนี้ไม่ได้อยู่ในรายการภาระงานหรือแบบประเมินที่ระบุ" : "ไม่พบไฟล์แนบ",
        );
      }
      const previousCycle = Math.max(
        0,
        ...data.evidenceAssessments
          .filter((item) => item.attachmentId === attachment.id)
          .map((item) => item.cycle),
      );
      const record: EvidenceAssessment = {
        id: newId("evi"),
        submissionId: submission.id,
        workloadEntryId: entry.id,
        attachmentId: attachment.id,
        cycle: previousCycle + 1,
        status: input.status,
        reason: input.reason.trim(),
        reviewerId: reviewer.id,
        assessedAt: iso(),
      };
      data.evidenceAssessments.push(record);
      audit("review", `ตรวจหลักฐาน ${attachment.name} (${input.status})`, {
        action: "review.evidence",
        targetType: "attachment",
        targetId: attachment.id,
      });
      commit();
      return copy(record);
    },
    async addReviewComment(submissionId, comment) {
      await wait();
      requireRole("admin");
      validateSubmissionContext(submissionId);
      if (typeof comment !== "string" || !comment.trim()) {
        throw new ServiceError("VALIDATION", "กรุณาพิมพ์ความเห็น");
      }
      const event = pushEvent({ submissionId, kind: "comment", comment: comment.trim() });
      audit("review", `บันทึกความเห็นประกอบการตรวจ (${submissionId})`, {
        action: "review.comment",
        targetType: "submission",
        targetId: submissionId,
      });
      commit();
      return copy(event);
    },

    async listAudit(limit) {
      await wait();
      requireRole("admin");
      if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 0) {
        throw new ServiceError("VALIDATION", "จำนวนรายการประวัติไม่ถูกต้อง");
      }
      return copy(db().auditEvents.slice(0, Math.floor(limit)));
    },
  };
  serviceResetters.set(service, async () => {
    await wait();
    requireRole("admin");
    persistedCache = buildSeed(now());
    cache = hydrateMockDb(persistedCache);
    commit();
  });
  return service;
}
