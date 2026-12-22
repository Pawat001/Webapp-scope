/**
 * Prototype implementation of AssessmentService backed by browser storage.
 * This is NOT a backend: data lives only in the current browser.
 */
import { createNode as makeNode, newId, pendingReview } from "@/domain/factories";
import { computeEntryScore, computeTotals, grandTotal } from "@/domain/scoring";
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
  Id,
  ReviewEvent,
  Role,
  User,
  WorkEntry,
} from "@/domain/types";
import {
  isKnowledgeRichTextDocument,
  type KnowledgeArticle,
  type KnowledgeArticleInput,
  type KnowledgeAttachment,
  type KnowledgeCategory,
  type KnowledgeCategoryInput,
} from "@/domain/knowledge";
import {
  evidenceRule,
  fileRuleForField,
  validateFile,
  validateWorkloadEntry,
} from "@/domain/validation";
import {
  applyReviewAction,
  canPersonnelEdit,
  canReviewEntries,
  statusAfterSubmit,
} from "@/domain/workflow";
import {
  ServiceError,
  type AdminAssessmentView,
  type AssessmentService,
  type PersonnelWorkloadCriterion,
  type PersonnelWorkloadField,
  type PersonnelWorkloadView,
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

export interface MockAssessmentService extends AssessmentService {
  /** Restores the original sample data. */
  reset(): Promise<void>;
}

export function createMockService(deps: MockServiceDeps): MockAssessmentService {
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
      if (schema !== 3) {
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
  const audit = (area: AuditArea, message: string) => {
    const list = db().auditEvents;
    list.unshift({ id: newId("aud"), actorId: actor().id, area, message, at: iso() });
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
    const legacyAttachments = [
      ...data.entries.flatMap((entry) => entry.attachments),
      ...data.archivedWorkloadEntries.flatMap((entry) => entry.attachments),
      ...data.archivedAttachments.map((item) => item.attachment),
    ];
    return legacyAttachments.some((attachment) => attachment.id === blobKey);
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

  /** Loads an entry and checks that the current staff member may still edit it. */
  const editableEntry = (entryId: Id) => {
    requireRole("personnel");
    const entry = find(db().entries, entryId, "รายการภาระงาน");
    const submission = find(db().submissions, entry.submissionId, "แบบประเมิน");
    if (submission.userId !== actor().id)
      throw new ServiceError("FORBIDDEN", "ท่านแก้ไขได้เฉพาะแบบประเมินของตนเอง");
    if (!canPersonnelEdit(submission.status)) {
      throw new ServiceError("CONFLICT", "แบบประเมินนี้ส่งแล้ว จึงแก้ไขไม่ได้");
    }
    const node = find(db().nodes, entry.nodeId, "เกณฑ์");
    return { entry, submission, node };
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

  const service: MockAssessmentService = {
    async reset() {
      persistedCache = buildSeed(now());
      cache = hydrateMockDb(persistedCache);
      commit();
    },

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

    async listUsers() {
      await wait();
      const me = actor();
      return copy(
        me.role === "admin" ? db().users : db().users.filter((user) => user.id === me.id),
      );
    },

    // ---- Rounds ----
    async listPeriods() {
      await wait();
      return copy(db().periods).sort((a, b) => b.startDate.localeCompare(a.startDate));
    },
    async createPeriod(input) {
      await wait();
      requireRole("admin");
      find(db().versions, input.versionId, "ฉบับเกณฑ์");
      if (input.endDate < input.startDate)
        throw new ServiceError("VALIDATION", "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น");
      const period = { id: newId("per"), status: "upcoming" as const, ...input };
      db().periods.push(period);
      audit("period", `สร้างรอบการประเมิน ${period.name}`);
      commit();
      return copy(period);
    },
    async updatePeriod(id, input) {
      await wait();
      requireRole("admin");
      const period = find(db().periods, id, "รอบการประเมิน");
      if (period.status === "closed")
        throw new ServiceError("CONFLICT", "รอบการประเมินที่ปิดแล้วแก้ไขไม่ได้");
      if (input.endDate < input.startDate)
        throw new ServiceError("VALIDATION", "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น");
      if (input.versionId !== period.versionId) {
        if (db().submissions.some((s) => s.periodId === id)) {
          throw new ServiceError("CONFLICT", "มีแบบประเมินในรอบนี้แล้ว จึงเปลี่ยนฉบับเกณฑ์ไม่ได้");
        }
        find(db().versions, input.versionId, "ฉบับเกณฑ์");
      }
      Object.assign(period, input);
      audit("period", `แก้ไขรอบการประเมิน ${period.name}`);
      commit();
      return copy(period);
    },
    async setPeriodStatus(id, status) {
      await wait();
      requireRole("admin");
      const period = find(db().periods, id, "รอบการประเมิน");
      if (period.status === "closed")
        throw new ServiceError("CONFLICT", "รอบการประเมินที่ปิดแล้วเปิดใหม่ไม่ได้");
      if (status === "open" && db().periods.some((p) => p.id !== id && p.status === "open")) {
        throw new ServiceError("CONFLICT", "มีรอบการประเมินที่เปิดอยู่แล้ว กรุณาปิดรอบนั้นก่อน");
      }
      period.status = status;
      audit(
        "period",
        `${status === "open" ? "เปิด" : status === "closed" ? "ปิด" : "ตั้งเป็นรอบถัดไป:"}รอบการประเมิน ${period.name}`,
      );
      commit();
      return copy(period);
    },
    async deletePeriod(id) {
      await wait();
      requireRole("admin");
      const period = find(db().periods, id, "รอบการประเมิน");
      if (db().submissions.some((s) => s.periodId === id)) {
        throw new ServiceError("CONFLICT", "มีแบบประเมินในรอบนี้แล้ว จึงลบไม่ได้");
      }
      db().periods = db().periods.filter((p) => p.id !== id);
      audit("period", `ลบรอบการประเมิน ${period.name}`);
      commit();
    },

    // ---- Criteria versions ----
    async listVersions() {
      await wait();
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
      const version = { id: newId("ver"), createdAt: iso(), ...input };
      db().versions.push(version);
      if (input.basedOnVersionId) {
        const source = versionNodes(input.basedOnVersionId).filter((n) => n.status === "active");
        const { nodes } = cloneNodes(source, () => newId("node"), { versionId: version.id });
        db().nodes.push(...nodes);
      }
      audit("criteria", `สร้างฉบับเกณฑ์ ${version.name}`);
      commit();
      return copy(version);
    },
    async updateVersion(id, input) {
      await wait();
      requireRole("admin");
      const version = find(db().versions, id, "ฉบับเกณฑ์");
      Object.assign(version, input);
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
      audit("criteria", `ลบฉบับเกณฑ์ ${version.name}`);
      commit();
    },

    // ---- Criteria ----
    async listNodes(versionId) {
      await wait();
      return copy(versionNodes(versionId));
    },
    async getNodeUsage(versionId) {
      await wait();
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
      const node = makeNode(versionId, input.parentId, input.title);
      if (input.parentId) node.acceptsEntries = true;
      const next = insertNode(versionNodes(versionId), node, input.parentId);
      replaceVersionNodes(versionId, next);
      audit("criteria", `เพิ่มเกณฑ์ "${input.title}"`);
      commit();
      return { nodes: copy(next), createdId: node.id };
    },
    async updateNode(id, patch) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      Object.assign(node, copy(patch));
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
      audit("criteria", `ย้ายเกณฑ์ "${node.title}"`);
      commit();
      return copy(next);
    },
    async duplicateNode(id) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      const result = duplicateSubtree(versionNodes(node.versionId), id, () => newId("node"));
      replaceVersionNodes(node.versionId, result.nodes);
      audit("criteria", `ทำสำเนาเกณฑ์ "${node.title}"`);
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
      audit("criteria", `${referenced ? "เก็บเกณฑ์เข้าคลัง" : "ลบเกณฑ์"} "${node.title}"`);
      commit();
      return { nodes: copy(next), outcome: referenced ? "archived" : "deleted" };
    },
    async setNodeStatus(id, status) {
      await wait();
      const node = find(db().nodes, id, "เกณฑ์");
      assertEditable(node.versionId);
      const next = setSubtreeStatus(versionNodes(node.versionId), id, status);
      replaceVersionNodes(node.versionId, next);
      audit(
        "criteria",
        `${status === "archived" ? "เก็บเกณฑ์เข้าคลัง" : "นำเกณฑ์กลับมาใช้"} "${node.title}"`,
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
      return copy({
        submission,
        period: find(data.periods, submission.periodId, "รอบการประเมิน"),
        version: find(data.versions, submission.versionId, "ฉบับเกณฑ์"),
        nodes,
        entries: entries.map((entry) =>
          workloadDataFromEntry(entry, participationById.get(entry.id) ?? {}),
        ),
        revisionRequests: entries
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
          })),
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
          workloadDataFromEntry(entry, participationById.get(entry.id) ?? {}),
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
      requireRole("personnel");
      if (userId !== actor().id)
        throw new ServiceError("FORBIDDEN", "ท่านสร้างได้เฉพาะแบบประเมินของตนเอง");
      const data = db();
      const existing = data.submissions.find((s) => s.userId === userId && s.periodId === periodId);
      if (existing) return copy(existing);
      const period = find(data.periods, periodId, "รอบการประเมิน");
      if (period.status !== "open")
        throw new ServiceError("CONFLICT", "รอบการประเมินนี้ยังไม่เปิดให้กรอกข้อมูล");
      // The criteria version is fixed on the submission at creation time.
      const submission = {
        id: newId("sub"),
        periodId,
        versionId: period.versionId,
        userId,
        status: "draft" as const,
        submittedAt: null,
        updatedAt: iso(),
      };
      data.submissions.push(submission);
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
      requireRole("personnel");
      const data = db();
      const submission = find(data.submissions, id, "แบบประเมิน");
      if (submission.userId !== actor().id)
        throw new ServiceError("FORBIDDEN", "ท่านส่งได้เฉพาะแบบประเมินของตนเอง");
      const entries = data.entries.filter((e) => e.submissionId === id);
      if (entries.length === 0)
        throw new ServiceError("VALIDATION", "กรุณาเพิ่มรายการภาระงานอย่างน้อย 1 รายการก่อนส่ง");
      const incomplete = entries.filter(
        (e) => validateWorkloadEntry(find(data.nodes, e.nodeId, "เกณฑ์"), e).count > 0,
      );
      if (incomplete.length > 0) {
        throw new ServiceError("VALIDATION", `ยังมี ${incomplete.length} รายการที่กรอกข้อมูลไม่ครบ`);
      }
      const from = submission.status;
      let to;
      try {
        to = statusAfterSubmit(from);
      } catch (error) {
        throw new ServiceError("CONFLICT", error instanceof Error ? error.message : "ส่งไม่สำเร็จ");
      }
      submission.status = to;
      submission.submittedAt = iso();
      submission.updatedAt = iso();
      // Entries the reviewer sent back return to the review queue; the request stays in the history.
      for (const e of entries) if (e.review.decision === "revision") e.review.decision = "pending";
      pushEvent({ submissionId: id, kind: "status", fromStatus: from, toStatus: to });
      audit("submission", to === "resubmitted" ? "ส่งแบบประเมินฉบับแก้ไข" : "ส่งแบบประเมิน");
      commit();
      return copy(submission);
    },

    // ---- Workload entries ----
    async createEntry(submissionId, nodeId) {
      await wait();
      requireRole("personnel");
      const data = db();
      const submission = find(data.submissions, submissionId, "แบบประเมิน");
      if (submission.userId !== actor().id)
        throw new ServiceError("FORBIDDEN", "ท่านแก้ไขได้เฉพาะแบบประเมินของตนเอง");
      if (!canPersonnelEdit(submission.status))
        throw new ServiceError("CONFLICT", "แบบประเมินนี้ส่งแล้ว จึงแก้ไขไม่ได้");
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
        if (f.type === "number" || f.type === "score") values[f.id] = Number(f.defaultValue);
        else if (f.type === "checkbox") values[f.id] = f.defaultValue === "true";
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
      commit();
      return workloadDataFromEntry(entry);
    },
    async updateEntry(id, patch) {
      await wait();
      const { entry, submission, node } = editableEntry(id);

      if (patch.scoreInput !== undefined) {
        throw new ServiceError("FORBIDDEN", "บุคลากรไม่สามารถกำหนดหรือปรับคะแนนการประเมิน");
      }

      if (patch.values !== undefined) {
        const validFieldIds = new Set(node.fields.map((field) => field.id));

        for (const fieldId of Object.keys(patch.values)) {
          if (!validFieldIds.has(fieldId)) {
            throw new ServiceError("VALIDATION", "พบข้อมูลช่องกรอกที่ไม่อยู่ในเกณฑ์การประเมิน");
          }

          const field = node.fields.find((item) => item.id === fieldId);

          if (field?.type === "score" && patch.values[fieldId] !== entry.values[fieldId]) {
            throw new ServiceError("FORBIDDEN", "บุคลากรไม่สามารถแก้ไขช่องคะแนนการประเมิน");
          }
        }

        entry.values = {
          ...entry.values,
          ...copy(patch.values),
        };
      }
      if (patch.note !== undefined) entry.note = patch.note;

      entry.proposedScore = computeEntryScore(node.scoring, entry);
      touch(entry, submission.id);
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
      commit();
    },

    // ---- Attachments ----
    async addAttachment(entryId, slotId, file, onProgress) {
      const { entry, submission, node } = editableEntry(entryId);
      const requirement = node.evidence.find((r) => r.id === slotId);
      const field = node.fields.find((f) => f.id === slotId);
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
      commit();
      onProgress?.(100);
      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },
    async updateAttachment(entryId, attachmentId, description) {
      await wait();
      const { entry, submission } = editableEntry(entryId);
      find(entry.attachments, attachmentId, "ไฟล์แนบ").description = description;
      touch(entry, submission.id);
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
      commit();
      return workloadDataFromEntry(entry, db().workloadFacts[entry.id] ?? {});
    },
    async getAttachmentUrl(attachment) {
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
      const me = actor();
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
      const data = db();
      const submission = find(data.submissions, submissionId, "แบบประเมิน");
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
      audit("review", `${text} ${who}`);
      commit();
      return copy(submission);
    },
    async reviewEntry(entryId, input) {
      await wait();
      const reviewer = requireRole("admin");
      const data = db();
      const entry = find(data.entries, entryId, "รายการภาระงาน");
      const submission = find(data.submissions, entry.submissionId, "แบบประเมิน");
      if (!canReviewEntries(submission.status)) {
        throw new ServiceError("CONFLICT", "แบบประเมินนี้ไม่อยู่ในขั้นตอนตรวจสอบ");
      }
      if (input.approvedScore !== null && input.approvedScore < 0) {
        throw new ServiceError("VALIDATION", "คะแนนต้องไม่ติดลบ");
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
      commit();
      return copy(entry);
    },
    async addReviewComment(submissionId, comment) {
      await wait();
      requireRole("admin");
      find(db().submissions, submissionId, "แบบประเมิน");
      if (!comment.trim()) throw new ServiceError("VALIDATION", "กรุณาพิมพ์ความเห็น");
      const event = pushEvent({ submissionId, kind: "comment", comment: comment.trim() });
      commit();
      return copy(event);
    },

    async listAudit(limit) {
      await wait();
      requireRole("admin");
      return copy(db().auditEvents.slice(0, limit));
    },
  };
  return service;
}
