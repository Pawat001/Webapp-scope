import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import { EntryDetails } from "@/features/workload/entry-details";
import type { AssessmentService } from "@/services";
import { getAuthService, getService, resetPrototypeData } from "@/services";
import { createMockService, MOCK_DB_KEY, resetMockService } from "@/services/mock/mock-service";
import type { MockDb } from "@/services/mock/migrations";
import { memoryFileStore, memoryKeyValueStore, type FileStore } from "@/services/mock/stores";
import { buildSeed } from "@/services/mock/seed";

let actorId = "u_admin";
let service: AssessmentService;
const as = (id: string) => (actorId = id);
const richTextContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Knowledge content" }] }],
};

async function createKnowledgeCategory() {
  return service.createCategory({ name: "คู่มือ", description: "ข้อมูลอ้างอิง", sortOrder: 1 });
}

beforeEach(() => {
  actorId = "u_admin";
  service = createMockService({
    kv: memoryKeyValueStore(),
    files: memoryFileStore(),
    getActorId: () => actorId,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Knowledge Center service", () => {
  it("allows Admins to create, update, and delete categories", async () => {
    const categoryInput = {
      name: "  ข่าวสาร  ",
      description: "รายการข่าว",
      sortOrder: 2,
      id: "forged-category-id",
      createdBy: "u_p1",
    };
    const category = await service.createCategory(categoryInput);
    expect(category.name).toBe("ข่าวสาร");
    expect(category.id).not.toBe("forged-category-id");
    expect(category.createdBy).toBe("u_admin");
    const updated = await service.updateCategory(category.id, {
      name: "ประกาศ",
      description: "ข่าวประชาสัมพันธ์",
      sortOrder: 0,
    });
    expect(updated).toMatchObject({ name: "ประกาศ", description: "ข่าวประชาสัมพันธ์", sortOrder: 0 });
    await service.deleteCategory(category.id);
    await expect(
      service.updateCategory(category.id, {
        name: "ประกาศ",
        description: "",
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses to delete a category referenced by any article", async () => {
    const category = await createKnowledgeCategory();
    await service.createArticle({
      title: "ร่าง",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    await expect(service.deleteCategory(category.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("restricts personnel to published articles and enforces Admin writes in the service", async () => {
    const category = await createKnowledgeCategory();
    const articleInput = {
      title: "ข่าวร่าง",
      type: "news" as const,
      categoryId: category.id,
      richTextContent,
      isFeatured: true,
      id: "forged-article-id",
      status: "published",
      createdBy: "u_p1",
    };
    const draft = await service.createArticle(articleInput);
    expect(draft).toMatchObject({ status: "draft", createdBy: "u_admin" });
    expect(draft.id).not.toBe("forged-article-id");
    const updatedDraft = await service.updateArticle(draft.id, { title: "ข่าวร่างฉบับแก้ไข" });
    expect(updatedDraft.title).toBe("ข่าวร่างฉบับแก้ไข");
    as("u_p1");
    expect(await service.listArticles()).not.toContainEqual(
      expect.objectContaining({ id: draft.id }),
    );
    await expect(service.getArticleById(draft.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.updateArticle(draft.id, { title: "แก้ไขโดยบุคลากร" })).rejects.toMatchObject(
      {
        code: "FORBIDDEN",
      },
    );
    await expect(service.publishArticle(draft.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.setFeatured(draft.id, false)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    as("u_admin");
    const published = await service.publishArticle(draft.id);
    expect(published).toMatchObject({ status: "published", isFeatured: true });
    as("u_p1");
    expect(await service.getArticleById(draft.id)).toEqual(published);
    expect(await service.listCategories()).toContainEqual(
      expect.objectContaining({ id: category.id }),
    );
    await expect(service.listKnowledgeAttachments(draft.id)).resolves.toEqual([]);

    as("u_admin");
    const unpublished = await service.unpublishArticle(draft.id);
    expect(unpublished).toMatchObject({ status: "draft", publishedAt: null, isFeatured: true });
    await service.setFeatured(draft.id, false);
    expect((await service.getArticleById(draft.id)).isFeatured).toBe(false);
    as("u_p1");
    await expect(service.getArticleById(draft.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await service.listCategories()).not.toContainEqual(
      expect.objectContaining({ id: category.id }),
    );
  });

  it("protects attachment ownership and keeps archived article blobs intact", async () => {
    const files = memoryFileStore();
    service = createMockService({
      kv: memoryKeyValueStore(),
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const first = await service.createArticle({
      title: "เอกสารหนึ่ง",
      type: "document",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const second = await service.createArticle({
      title: "เอกสารสอง",
      type: "document",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const file = new File(["safe knowledge file"], "guide.pdf", { type: "application/pdf" });
    const attachment = await service.addKnowledgeAttachment(first.id, file);
    expect(await service.getKnowledgeAttachment(first.id, attachment.id)).toBe(file);
    await expect(service.removeKnowledgeAttachment(second.id, attachment.id)).rejects.toMatchObject(
      {
        code: "VALIDATION",
      },
    );
    await expect(service.getKnowledgeAttachment(second.id, attachment.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    await service.archiveArticle(first.id);
    expect((await service.getArticleById(first.id)).attachmentIds).toContain(attachment.id);
    expect(await files.get(attachment.blobKey)).toBe(file);
    as("u_p1");
    await expect(service.getArticleById(first.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    as("u_admin");
    await service.removeKnowledgeAttachment(first.id, attachment.id);
    expect(await files.get(attachment.blobKey)).toBeNull();
  });

  it("validates cover files and replaces or removes cover blobs independently of attachments", async () => {
    const files = memoryFileStore();
    service = createMockService({
      kv: memoryKeyValueStore(),
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "บทความภาพปก",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });

    await expect(
      service.setArticleCover(article.id, new File(["gif"], "cover.gif", { type: "image/gif" })),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.setArticleCover(
        article.id,
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await service.getArticleById(article.id)).coverImage).toBeNull();

    const firstFile = new File(["first cover"], "cover.png", { type: "image/png" });
    const first = await service.setArticleCover(article.id, firstFile);
    expect(first.coverImage).toMatchObject({
      fileName: "cover.png",
      mimeType: "image/png",
      size: firstFile.size,
      uploadedBy: "u_admin",
    });
    const firstBlobKey = first.coverImage?.blobKey;
    expect(firstBlobKey).toBeTruthy();
    expect(await service.getArticleCover(article.id)).toBe(firstFile);
    expect(first.attachmentIds).toEqual([]);

    const secondFile = new File(["second cover"], "cover.webp", { type: "image/webp" });
    const second = await service.setArticleCover(article.id, secondFile);
    expect(second.coverImage?.blobKey).not.toBe(firstBlobKey);
    expect(await service.getArticleCover(article.id)).toBe(secondFile);
    expect(firstBlobKey && (await files.get(firstBlobKey))).toBeNull();

    const removed = await service.removeArticleCover(article.id);
    expect(removed.coverImage).toBeNull();
    expect(await files.get(second.coverImage!.blobKey)).toBeNull();
    expect(await service.removeArticleCover(article.id)).toMatchObject({ coverImage: null });
  });

  it("blocks Admin cover changes for Archived Articles, including articles without a cover", async () => {
    const files = memoryFileStore();
    service = createMockService({
      kv: memoryKeyValueStore(),
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const withCover = await service.createArticle({
      title: "บทความที่เก็บเข้าคลังพร้อมภาพ",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const originalFile = new File(["original"], "original.png", { type: "image/png" });
    const original = await service.setArticleCover(withCover.id, originalFile);
    const originalBlobKey = original.coverImage?.blobKey;
    if (!originalBlobKey) throw new Error("cover blob key missing");
    await service.archiveArticle(withCover.id);

    await expect(
      service.setArticleCover(withCover.id, new File(["new"], "new.png", { type: "image/png" })),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(service.removeArticleCover(withCover.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect((await service.getArticleById(withCover.id)).coverImage?.blobKey).toBe(originalBlobKey);
    expect(await files.get(originalBlobKey)).toBe(originalFile);

    const withoutCover = await service.createArticle({
      title: "บทความที่เก็บเข้าคลังโดยไม่มีภาพ",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    await service.archiveArticle(withoutCover.id);
    await expect(service.removeArticleCover(withoutCover.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect((await service.getArticleById(withoutCover.id)).coverImage).toBeNull();
  });

  it("rolls back failed cover metadata writes without losing the previous blob", async () => {
    const backing = memoryKeyValueStore();
    const blobs = new Map<string, Blob>();
    const files: FileStore = {
      put: async (id, blob) => void blobs.set(id, blob),
      get: async (id) => blobs.get(id) ?? null,
      remove: async (id) => void blobs.delete(id),
    };
    let failNextWrite = false;
    const kv = {
      get: (key: string) => backing.get(key),
      set: (key: string, value: string) => {
        if (failNextWrite) {
          failNextWrite = false;
          throw new Error("storage write failed");
        }
        backing.set(key, value);
      },
      remove: (key: string) => backing.remove(key),
    };
    service = createMockService({ kv, files, getActorId: () => actorId });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "บทความ rollback",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const originalFile = new File(["original"], "original.jpg", { type: "image/jpeg" });
    const original = await service.setArticleCover(article.id, originalFile);
    const originalBlobKey = original.coverImage?.blobKey;
    if (!originalBlobKey) throw new Error("cover blob key missing");

    failNextWrite = true;
    await expect(service.removeArticleCover(article.id)).rejects.toMatchObject({ code: "UNKNOWN" });
    expect((await service.getArticleById(article.id)).coverImage?.blobKey).toBe(originalBlobKey);
    expect(await files.get(originalBlobKey)).toBe(originalFile);

    failNextWrite = true;
    await expect(
      service.setArticleCover(
        article.id,
        new File(["replacement"], "replacement.webp", { type: "image/webp" }),
      ),
    ).rejects.toMatchObject({ code: "UNKNOWN" });
    expect((await service.getArticleById(article.id)).coverImage?.blobKey).toBe(originalBlobKey);
    expect(await files.get(originalBlobKey)).toBe(originalFile);
    expect([...blobs.keys()]).toEqual([originalBlobKey]);
    const stored = JSON.parse(backing.get(MOCK_DB_KEY) ?? "null") as MockDb;
    expect(
      stored.knowledgeArticles.find((item) => item.id === article.id)?.coverImage?.blobKey,
    ).toBe(originalBlobKey);
  });

  it("leaves metadata and the previous cover unchanged when FileStore put fails", async () => {
    const blobs = new Map<string, Blob>();
    let failPut = false;
    const files: FileStore = {
      put: async (id, blob) => {
        if (failPut) throw new Error("file write failed");
        blobs.set(id, blob);
      },
      get: async (id) => blobs.get(id) ?? null,
      remove: async (id) => void blobs.delete(id),
    };
    service = createMockService({
      kv: memoryKeyValueStore(),
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "บทความ FileStore put",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const originalFile = new File(["original"], "original.png", { type: "image/png" });
    const original = await service.setArticleCover(article.id, originalFile);
    const originalBlobKey = original.coverImage?.blobKey;
    if (!originalBlobKey) throw new Error("cover blob key missing");

    failPut = true;
    await expect(
      service.setArticleCover(
        article.id,
        new File(["replacement"], "new.png", { type: "image/png" }),
      ),
    ).rejects.toThrow("file write failed");
    expect((await service.getArticleById(article.id)).coverImage?.blobKey).toBe(originalBlobKey);
    expect(await files.get(originalBlobKey)).toBe(originalFile);
    expect([...blobs.keys()]).toEqual([originalBlobKey]);
  });

  it("treats old-cover cleanup as best effort after metadata succeeds", async () => {
    const kv = memoryKeyValueStore();
    const blobs = new Map<string, Blob>();
    let failRemove = false;
    const files: FileStore = {
      put: async (id, blob) => void blobs.set(id, blob),
      get: async (id) => blobs.get(id) ?? null,
      remove: async (id) => {
        if (failRemove) throw new Error("file removal failed");
        blobs.delete(id);
      },
    };
    const cleanupErrors = vi.spyOn(console, "error").mockImplementation(() => {});
    service = createMockService({
      kv,
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "บทความ cleanup",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const originalFile = new File(["original"], "original.png", { type: "image/png" });
    const original = await service.setArticleCover(article.id, originalFile);
    const originalBlobKey = original.coverImage?.blobKey;
    if (!originalBlobKey) throw new Error("cover blob key missing");
    failRemove = true;

    const replacementFile = new File(["replacement"], "replacement.webp", {
      type: "image/webp",
    });
    const replaced = await service.setArticleCover(article.id, replacementFile);
    const replacementBlobKey = replaced.coverImage?.blobKey;
    if (!replacementBlobKey) throw new Error("replacement cover blob key missing");
    expect(replaced.coverImage?.fileName).toBe("replacement.webp");
    const persistedReplacement = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    expect(
      persistedReplacement.knowledgeArticles.find((item) => item.id === article.id)?.coverImage
        ?.blobKey,
    ).toBe(replacementBlobKey);
    expect(await files.get(replacementBlobKey)).toBe(replacementFile);
    expect(await files.get(originalBlobKey)).toBe(originalFile);

    await expect(service.removeArticleCover(article.id)).resolves.toMatchObject({
      coverImage: null,
    });
    expect((await service.getArticleById(article.id)).coverImage).toBeNull();
    const persistedRemoval = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    expect(
      persistedRemoval.knowledgeArticles.find((item) => item.id === article.id)?.coverImage,
    ).toBeNull();
    expect(await files.get(replacementBlobKey)).toBe(replacementFile);
    expect(cleanupErrors).toHaveBeenCalledTimes(2);
  });

  it("does not delete a cover blob that another metadata record still references", async () => {
    const kv = memoryKeyValueStore();
    const files = memoryFileStore();
    service = createMockService({ kv, files, getActorId: () => actorId });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "บทความที่ใช้ Blob ร่วมกัน",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const coverFile = new File(["shared"], "shared.png", { type: "image/png" });
    const withCover = await service.setArticleCover(article.id, coverFile);
    const blobKey = withCover.coverImage?.blobKey;
    if (!blobKey) throw new Error("cover blob key missing");
    const attachment = await service.addKnowledgeAttachment(
      article.id,
      new File(["attachment"], "guide.pdf", { type: "application/pdf" }),
    );

    const persisted = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as MockDb;
    const storedAttachment = persisted.knowledgeAttachments.find(
      (item) => item.id === attachment.id,
    );
    if (!storedAttachment) throw new Error("attachment metadata missing");
    storedAttachment.blobKey = blobKey;
    kv.set(MOCK_DB_KEY, JSON.stringify(persisted));
    service = createMockService({ kv, files, getActorId: () => actorId });

    await service.removeArticleCover(article.id);

    expect((await service.getArticleById(article.id)).coverImage).toBeNull();
    expect(await files.get(blobKey)).toBe(coverFile);
  });

  it("allows Personnel to read covers only for readable articles", async () => {
    const files = memoryFileStore();
    service = createMockService({
      kv: memoryKeyValueStore(),
      files,
      getActorId: () => actorId,
    });
    const category = await createKnowledgeCategory();
    const article = await service.createArticle({
      title: "เผยแพร่พร้อมภาพปก",
      type: "guide",
      categoryId: category.id,
      richTextContent,
      isFeatured: false,
    });
    const file = new File(["published cover"], "published.png", { type: "image/png" });
    await service.setArticleCover(article.id, file);
    as("u_p1");
    await expect(service.getArticleCover(article.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    as("u_admin");
    await service.publishArticle(article.id);
    as("u_p1");
    await expect(service.getArticleCover(article.id)).resolves.toBe(file);

    as("u_p1");
    expect(await service.getArticleCover(article.id)).toBe(file);
    await expect(
      service.setArticleCover(article.id, new File(["no"], "no.png", { type: "image/png" })),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.removeArticleCover(article.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    as("u_admin");
    await service.archiveArticle(article.id);
    as("u_p1");
    await expect(service.getArticleCover(article.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("requires a signed-in user for Knowledge reads", async () => {
    actorId = "";
    await expect(service.listCategories()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listArticles()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.getArticleById("missing")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("audit access", () => {
  it("allows Admins to read audit events and denies Personnel without changing the events", async () => {
    as("u_admin");
    const before = await service.listAudit(1000);
    expect(before.length).toBeGreaterThan(0);

    as("u_p1");
    await expect(service.listAudit(1000)).rejects.toMatchObject({ code: "FORBIDDEN" });

    as("u_admin");
    expect(await service.listAudit(1000)).toEqual(before);
  });
});

describe("criteria protection and versions", () => {
  it("archives a criterion that has submissions instead of deleting it, and can restore it", async () => {
    const result = await service.removeNode("n_research_pub");
    expect(result.outcome).toBe("archived");
    expect(result.nodes.find((n) => n.id === "n_research_pub")?.status).toBe("archived");
    const restored = await service.setNodeStatus("n_research_pub", "active");
    expect(restored.find((n) => n.id === "n_research_pub")?.status).toBe("active");
  });
  it("deletes a criterion nobody has used", async () => {
    const { createdId } = await service.createNode("ver_2570", { parentId: null, title: "ใหม่" });
    const result = await service.removeNode(createdId);
    expect(result.outcome).toBe("deleted");
    expect(result.nodes.some((n) => n.id === createdId)).toBe(false);
  });
  it("blocks changes to a version used by a closed round", async () => {
    await expect(service.updateNode("v1_n_research_pub", { title: "x" })).rejects.toMatchObject({
      code: "VERSION_LOCKED",
    });
  });
  it("keeps past assessments unchanged when the current criteria change", async () => {
    as("u_p1");
    const before = await service.getPersonnelWorkloadView("sub_p1_old");
    as("u_admin");
    const version = await service.createVersion({
      name: "ฉบับใหม่",
      note: "",
      basedOnVersionId: "ver_2570",
    });
    const nodes = await service.listNodes(version.id);
    const copyOfPub = nodes.find((n) => n.title === "ผลงานตีพิมพ์เผยแพร่");
    expect(copyOfPub && copyOfPub.id !== "n_research_pub").toBe(true);
    await service.updateNode("n_research_pub", { title: "เปลี่ยนชื่อ" });
    as("u_p1");
    const after = await service.getPersonnelWorkloadView("sub_p1_old");
    expect(after.nodes).toEqual(before.nodes);
    expect(after.entries).toEqual(before.entries);
  });
  it("only administrators can change criteria", async () => {
    as("u_p1");
    await expect(
      service.createNode("ver_2570", { parentId: null, title: "x" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("staff submission and review", () => {
  it("returns only own approved scores for published periods and revokes access on unpublish", async () => {
    as("u_p1");
    await expect(service.getMyPublishedResult("per_2569_2")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(service.getMyPublishedResult("per_2570_1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    const ownSubmissions = await service.listMySubmissions("u_p1");
    expect(JSON.stringify(ownSubmissions)).not.toMatch(/proposedScore|approvedScore|scoreInput/);
    const workload = await service.getPersonnelWorkloadView("sub_p1_old");
    expect(JSON.stringify(workload)).not.toMatch(
      /proposedScore|approvedScore|scoreInput|reviewerId/,
    );
    as("u_admin");
    await service.publishPeriod("per_2569_2");
    as("u_p1");
    const result = await service.getMyPublishedResult("per_2569_2");
    expect(result).not.toBeNull();
    expect(result?.items.length).toBeGreaterThan(0);
    expect(result?.totalScore).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toMatch(/proposed|comment|review|evidence|audit|userId/);
    await expect(service.getMyPublishedResult("per_2570_1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    as("u_admin");
    await service.unpublishPeriod("per_2569_2", "ทดสอบยกเลิกเผยแพร่");
    as("u_p1");
    await expect(service.getMyPublishedResult("per_2569_2")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(service.getMyPublishedResult("missing-period")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("denies non-Personnel access to the published result read model", async () => {
    as("u_admin");
    await expect(service.getMyPublishedResult("per_2569_2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("renders the Personnel workload model without score or review details", async () => {
    as("u_p1");
    const view = await service.getPersonnelWorkloadView("sub_p1");
    const entry = view.entries.find((candidate) =>
      view.nodes
        .find((node) => node.id === candidate.nodeId)
        ?.fields.some((field) => field.visible),
    );
    if (!entry) throw new Error("seed has no entry with factual fields");
    const node = view.nodes.find((item) => item.id === entry.nodeId);
    if (!node) throw new Error("entry criterion missing");

    const { container } = render(
      createElement(EntryDetails, { node, entry, onPreview: () => undefined }),
    );
    expect(container.textContent).not.toBe("");
    expect(container.textContent).not.toMatch(/คะแนน|ผลการตรวจ|ผู้ตรวจอนุมัติ|การให้คะแนน/);
  });

  it("Personnel cannot access the combined bundle or modify score input directly", async () => {
    as("u_p1");
    await expect(service.getSubmissionBundle("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getSubmissionBundle("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const target = workload.entries[0];
    if (!target) throw new Error("seed changed");
    await expect(
      service.updateEntry(target.id, {
        scoreInput: { optionId: "so_course_team", contributorRole: null, manual: null },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("allows deleting a legacy workload entry while retaining its historical score snapshot", async () => {
    as("u_admin");
    const before = await service.getAdminAssessmentView("sub_p1");
    const target = before.entries[0];
    if (!target) throw new Error("seed changed");
    const snapshot = before.legacyHistory.find((item) => item.workloadEntryId === target.id);
    if (!snapshot) throw new Error("legacy snapshot missing");

    as("u_p1");
    await service.deleteEntry(target.id);

    as("u_admin");
    const after = await service.getAdminAssessmentView("sub_p1");
    expect(after.entries.some((entry) => entry.id === target.id)).toBe(false);
    expect(after.archivedEntries).toContainEqual(target);
    expect(after.legacyHistory).toContainEqual(snapshot);
  });
  it("retains historically assessed attachment bytes and serves them only to Admin", async () => {
    const kv = memoryKeyValueStore();
    const files = memoryFileStore();
    const seed = buildSeed(1);
    const target = seed.workloadEntries.find(
      (entry) => entry.submissionId === "sub_p1" && entry.attachments.length > 0,
    );
    const unrelated = seed.workloadEntries.find(
      (entry) =>
        entry.submissionId === "sub_p2" &&
        entry.attachments.some((attachment) => attachment.id !== target?.attachments[0]?.id),
    );
    if (!target?.attachments[0] || !unrelated?.attachments[0])
      throw new Error("seed attachments missing");
    const attachment = target.attachments[0];
    attachment.inlineUrl = null;
    const unrelatedAttachment = unrelated.attachments[0];
    const historicalBlob = new Blob(["historical evidence"]);
    const unrelatedBlob = new Blob(["unrelated evidence"]);
    await files.put(attachment.id, historicalBlob);
    await files.put(unrelatedAttachment.id, unrelatedBlob);
    seed.evidenceAssessments.push({
      id: "historical-evidence-assessment",
      submissionId: target.submissionId,
      workloadEntryId: target.id,
      attachmentId: attachment.id,
      cycle: 1,
      status: "verified",
      reason: "Evidence verified",
      reviewerId: "u_rev",
      assessedAt: "2025-01-01T00:00:00.000Z",
    });
    kv.set(MOCK_DB_KEY, JSON.stringify(seed));
    service = createMockService({ kv, files, getActorId: () => actorId });

    as("u_p1");
    await service.deleteEntry(target.id);
    await expect(service.getAttachmentUrl(attachment)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await files.get(attachment.id)).toBe(historicalBlob);
    expect(await files.get(unrelatedAttachment.id)).toBe(unrelatedBlob);

    as("u_admin");
    const view = await service.getAdminAssessmentView("sub_p1");
    expect(
      view.archivedEntries.find((entry) => entry.id === target.id)?.attachments,
    ).toContainEqual(attachment);
    expect(view.evidenceAssessments).toContainEqual(
      expect.objectContaining({ attachmentId: attachment.id, workloadEntryId: target.id }),
    );
    expect(await service.getAttachmentUrl(attachment)).toMatch(/^blob:/);

    const restoredService = createMockService({ kv, files, getActorId: () => actorId });
    const restoredView = await restoredService.getAdminAssessmentView("sub_p1");
    expect(restoredView.archivedEntries.some((entry) => entry.id === target.id)).toBe(true);
    expect(await restoredService.getAttachmentUrl(attachment)).toMatch(/^blob:/);
  });
  it("refuses to submit while entries are incomplete, then accepts once fixed", async () => {
    as("u_p1");
    await expect(service.submitSubmission("sub_p1")).rejects.toMatchObject({ code: "VALIDATION" });
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const incomplete = workload.entries.find((e) => e.nodeId === "n_teach_self");
    if (!incomplete) throw new Error("seed changed");
    const updated = await service.updateEntry(incomplete.id, {
      values: { ...incomplete.values, f_train_dates: { from: "2026-11-01", to: "2026-11-02" } },
    });
    expect(updated.values["f_train_dates"]).toEqual({ from: "2026-11-01", to: "2026-11-02" });
    expect(updated).not.toHaveProperty("proposedScore");
    expect(updated).not.toHaveProperty("scoreInput");
    await service.addAttachment(
      incomplete.id,
      "ev_train_cert",
      new File(["x"], "cert.pdf", { type: "application/pdf" }),
    );
    expect((await service.submitSubmission("sub_p1")).status).toBe("submitted");
    await expect(service.updateEntry(incomplete.id, { note: "late" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });
  it("rejects attachments that break the file rules", async () => {
    as("u_p1");
    const workload = await service.getPersonnelWorkloadView("sub_p1");
    const target = workload.entries.find((e) => e.nodeId === "n_teach_self");
    if (!target) throw new Error("seed changed");
    await expect(
      service.addAttachment(target.id, "ev_train_cert", new File(["x"], "cert.exe")),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
  it("keeps the proposed score when an Admin adjusts it, and records the history", async () => {
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p2");
    const target = bundle.entries.find((e) => e.nodeId === "n_service_speaker");
    if (!target) throw new Error("seed changed");
    const reviewed = await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1,
      comment: "ปรับตามชั่วโมง",
    });
    expect(reviewed.proposedScore).toBe(2);
    expect(reviewed.review.approvedScore).toBe(1);
    const after = await service.getSubmissionBundle("sub_p2");
    expect(after.submission.status).toBe("under_review");
    expect(
      after.history.some(
        (h) => h.kind === "score_adjusted" && h.previousScore === 2 && h.newScore === 1,
      ),
    ).toBe(true);
    await expect(service.applyReviewAction("sub_p2", "approve", "")).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });
  it("persists each successive Admin assessment as a separate history cycle", async () => {
    const kv = memoryKeyValueStore();
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
    });
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p2");
    const target = bundle.entries.find((entry) => entry.nodeId === "n_service_speaker");
    if (!target) throw new Error("seed changed");

    await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1,
      comment: "first assessment",
    });
    await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1.5,
      comment: "reassessment",
    });

    const persisted = JSON.parse(kv.get(MOCK_DB_KEY) ?? "null") as {
      assessments: Array<{ workloadEntryId: string; cycle: number; reason: string }>;
    };
    expect(
      persisted.assessments
        .filter((assessment) => assessment.workloadEntryId === target.id)
        .map(({ cycle, reason }) => ({ cycle, reason })),
    ).toEqual([
      { cycle: 1, reason: "first assessment" },
      { cycle: 2, reason: "reassessment" },
    ]);
  });
  it("sends a submission back for revision and takes it again after resubmission", async () => {
    as("u_p4");
    expect((await service.submitSubmission("sub_p4")).status).toBe("resubmitted");
    as("u_rev");
    const bundle = await service.getSubmissionBundle("sub_p4");
    expect(bundle.entries.every((e) => e.review.decision !== "revision")).toBe(true);
    for (const e of bundle.entries)
      await service.reviewEntry(e.id, { decision: "approved", approvedScore: null, comment: "" });
    expect((await service.applyReviewAction("sub_p4", "approve", "")).status).toBe("approved");
    const history = (await service.getSubmissionBundle("sub_p4")).history;
    expect(history.filter((h) => h.kind === "status").map((h) => h.toStatus)).toEqual(
      expect.arrayContaining(["revision_required", "resubmitted", "under_review", "approved"]),
    );
  });
  it("staff cannot review", async () => {
    as("u_p1");
    await expect(service.applyReviewAction("sub_p2", "start", "")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("Phase 2.2 — period lifecycle, authorization, workflow, scoring, evidence, and audit", () => {
  it("publishes only complete periods with an approved submission and audits publish/unpublish", async () => {
    const kv = memoryKeyValueStore();
    const db = buildSeed(1);
    const approved = db.submissions.find((submission) => submission.id === "sub_p5");
    const rejected = db.submissions.find((submission) => submission.id === "sub_p1_old");
    if (!approved || !rejected) throw new Error("seed submissions missing");
    approved.periodId = "per_2570_2";
    rejected.periodId = "per_2570_2";
    rejected.status = "rejected";
    kv.set(MOCK_DB_KEY, JSON.stringify(db));
    let now = Date.parse("2027-01-02T03:04:05.000Z");
    service = createMockService({
      kv,
      files: memoryFileStore(),
      getActorId: () => actorId,
      now: () => now,
    });
    const published = await service.publishPeriod("per_2570_2");
    expect(published).toMatchObject({
      publishedAt: "2027-01-02T03:04:05.000Z",
      publishedBy: "u_admin",
    });
    await expect(service.publishPeriod("per_2570_2")).rejects.toMatchObject({ code: "CONFLICT" });
    const beforeUnpublish = await service.getAdminAssessmentView("sub_p5");
    await expect(service.unpublishPeriod("per_2570_2", "  ")).rejects.toMatchObject({
      code: "VALIDATION",
    });
    now += 1000;
    const unpublished = await service.unpublishPeriod("per_2570_2", "แก้ไขผลก่อนเผยแพร่ใหม่");
    expect(unpublished).toMatchObject({ publishedAt: null, publishedBy: null });
    expect((await service.getAdminAssessmentView("sub_p5")).assessments).toEqual(
      beforeUnpublish.assessments,
    );
    await expect(service.unpublishPeriod("per_2570_2", "again")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    const audit = await service.listAudit(10);
    expect(audit[0]).toMatchObject({
      actorId: "u_admin",
      action: "period.unpublish_results",
      targetType: "period",
      targetId: "per_2570_2",
      message: expect.stringContaining("แก้ไขผลก่อนเผยแพร่ใหม่"),
      at: "2027-01-02T03:04:06.000Z",
    });
    expect(audit[1]).toMatchObject({
      actorId: "u_admin",
      action: "period.publish_results",
      targetType: "period",
      targetId: "per_2570_2",
      at: "2027-01-02T03:04:05.000Z",
    });
  });

  it.each(["draft", "submitted", "under_review", "revision_required", "resubmitted"] as const)(
    "blocks publication for %s submissions",
    async (status) => {
      const kv = memoryKeyValueStore();
      const db = buildSeed(1);
      db.submissions[0]!.periodId = "per_2570_2";
      db.submissions[0]!.status = status;
      db.submissions[1]!.periodId = "per_2570_2";
      db.submissions[1]!.status = "approved";
      kv.set(MOCK_DB_KEY, JSON.stringify(db));
      service = createMockService({ kv, files: memoryFileStore(), getActorId: () => actorId });
      await expect(service.publishPeriod("per_2570_2")).rejects.toMatchObject({ code: "CONFLICT" });
    },
  );

  it("blocks empty and rejected-only periods, ignores Personnel without submissions, and enforces Admin", async () => {
    const kv = memoryKeyValueStore();
    const db = buildSeed(1);
    db.submissions[0]!.periodId = "per_2570_2";
    db.submissions[0]!.status = "rejected";
    kv.set(MOCK_DB_KEY, JSON.stringify(db));
    service = createMockService({ kv, files: memoryFileStore(), getActorId: () => actorId });
    await expect(service.publishPeriod("per_2570_2")).rejects.toMatchObject({ code: "CONFLICT" });
    as("u_p1");
    await expect(service.publishPeriod("per_2570_2")).rejects.toMatchObject({ code: "FORBIDDEN" });
    as("u_admin");
    const emptyPeriodDb = buildSeed(1);
    kv.set(MOCK_DB_KEY, JSON.stringify(emptyPeriodDb));
    service = createMockService({ kv, files: memoryFileStore(), getActorId: () => actorId });
    await expect(service.publishPeriod("per_2570_2")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("allows Admin to open, close, and reopen periods while blocking Personnel", async () => {
    as("u_p1");
    await expect(service.setPeriodStatus("per_2570_1", "closed")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.setPeriodStatus("per_2570_2", "open")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      service.createPeriod({
        name: "รอบที่บุคลากรสร้าง",
        startDate: "2027-01-01",
        endDate: "2027-02-01",
        versionId: "ver_2570",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    as("u_admin");
    const closed = await service.setPeriodStatus("per_2570_1", "closed");
    expect(closed.status).toBe("closed");
    const reopened = await service.setPeriodStatus("per_2570_1", "open");
    expect(reopened.status).toBe("open");
    await service.generatePeriodRoster("per_2570_2");
    await service.confirmPeriodRoster("per_2570_2");
    const openedUpcoming = await service.setPeriodStatus("per_2570_2", "open");
    expect(openedUpcoming.status).toBe("open");
  });

  it("blocks all Personnel writes in closed periods while preserving records and permitting Admin review", async () => {
    as("u_admin");
    const beforeSubP4 = await service.getAdminAssessmentView("sub_p4");
    const beforeSubP5 = await service.getAdminAssessmentView("sub_p5");
    const beforeSubP2 = await service.getAdminAssessmentView("sub_p2");
    await service.setPeriodStatus("per_2570_1", "closed");

    as("u_p1");
    const subP1View = await service.getPersonnelWorkloadView("sub_p1");
    const targetEntry = subP1View.entries[0];
    if (!targetEntry) throw new Error("seed changed");
    const existingAttachment = targetEntry.attachments[0];
    if (!existingAttachment) throw new Error("seed attachment missing");

    await expect(service.createEntry("sub_p1", "n_teach_course")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(
      service.updateEntry(targetEntry.id, { note: "closed edit" }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(service.deleteEntry(targetEntry.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      service.addAttachment(
        targetEntry.id,
        "ev_course_table",
        new File(["doc"], "table.pdf", { type: "application/pdf" }),
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      service.updateAttachment(targetEntry.id, existingAttachment.id, "updated"),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      service.removeAttachment(targetEntry.id, existingAttachment.id),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(service.submitSubmission("sub_p1")).rejects.toMatchObject({ code: "CONFLICT" });

    as("u_p6");
    await expect(service.getOrCreateSubmission("u_p6", "per_2570_1")).rejects.toMatchObject({
      code: "CONFLICT",
    });

    // Admin review/scoring/evidence review still works while the period is closed.
    as("u_admin");
    const p2Target = beforeSubP2.entries.find((item) => item.nodeId === "n_service_speaker");
    if (!p2Target?.attachments[0]) throw new Error("sub_p2 speaker entry missing");
    const evReview = await service.reviewEvidence({
      submissionId: "sub_p2",
      entryId: p2Target.id,
      attachmentId: p2Target.attachments[0].id,
      status: "verified",
      reason: "เอกสารถูกต้อง",
    });
    expect(evReview.status).toBe("verified");
    const scored = await service.reviewEntry(p2Target.id, {
      decision: "approved",
      approvedScore: 2,
      comment: "อนุมัติหลังปิดรอบ",
    });
    expect(scored.review.decision).toBe("approved");

    // Reopening preserves all existing submissions, scores, reviews, and histories.
    await service.setPeriodStatus("per_2570_1", "open");
    const afterSubP4 = await service.getAdminAssessmentView("sub_p4");
    const afterSubP5 = await service.getAdminAssessmentView("sub_p5");
    expect(afterSubP4.submission).toEqual(beforeSubP4.submission);
    expect(afterSubP4.assessments).toEqual(beforeSubP4.assessments);
    expect(afterSubP4.history).toEqual(beforeSubP4.history);
    expect(afterSubP5.submission).toEqual(beforeSubP5.submission);
    expect(afterSubP5.assessments).toEqual(beforeSubP5.assessments);
    expect(afterSubP5.history).toEqual(beforeSubP5.history);
  });

  it("enforces service-layer authorization, ownership, and forged-payload rejection", async () => {
    // Unauthenticated direct calls fail.
    as("");
    await expect(service.listPeriods()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listUsers()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listVersions()).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Personnel cannot read Admin-only criteria scoring/usage/review/audit methods.
    as("u_p1");
    await expect(service.listVersions()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listNodes("ver_2570")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.getNodeUsage("ver_2570")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.listSubmissionSummaries("per_2570_1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getAdminAssessmentView("sub_p1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.listAudit(10)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      service.reviewEntry("ent_seed_1", { decision: "approved", approvedScore: 5, comment: "" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      service.reviewEvidence({
        submissionId: "sub_p2",
        entryId: "ent_seed_3",
        attachmentId: "att_seed_2",
        status: "verified",
        reason: "",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.addReviewComment("sub_p1", "forged")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Personnel cannot access or mutate another user's records or impersonate another userId.
    await expect(service.listMySubmissions("u_p2")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.getOrCreateSubmission("u_p2", "per_2570_1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.getPersonnelWorkloadView("sub_p2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.createEntry("sub_p2", "n_teach_course")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.updateEntry("ent_seed_3", { note: "hijack" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.deleteEntry("ent_seed_3")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.submitSubmission("sub_p2")).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Personnel cannot inject forged role, actor, owner, or score/review fields.
    const ownView = await service.getPersonnelWorkloadView("sub_p1");
    const ownEntry = ownView.entries[0];
    if (!ownEntry) throw new Error("seed changed");
    for (const forged of [
      { role: "admin", note: "forged" },
      { actorId: "u_admin", note: "forged" },
      { userId: "u_p2", note: "forged" },
      { proposedScore: 99 },
      { approvedScore: 99 },
      { review: { decision: "approved" } },
    ]) {
      await expect(
        service.updateEntry(
          ownEntry.id,
          forged as unknown as Parameters<typeof service.updateEntry>[1],
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }

    // Personnel cannot see in-progress under_review revision decisions before Admin returns the submission.
    as("u_admin");
    const p2 = await service.getAdminAssessmentView("sub_p2");
    const p2Entry = p2.entries[0];
    if (!p2Entry) throw new Error("seed changed");
    await service.reviewEntry(p2Entry.id, {
      decision: "revision",
      approvedScore: null,
      comment: "ข้อความภายในระหว่างตรวจ",
    });
    as("u_p2");
    const p2PersonnelView = await service.getPersonnelWorkloadView("sub_p2");
    expect(p2PersonnelView.submission.status).toBe("under_review");
    expect(p2PersonnelView.revisionRequests).toEqual([]);
  });

  it("allows correcting only returned entries during revision_required and keeps unaffected scores unchanged", async () => {
    as("u_admin");
    const before = await service.getAdminAssessmentView("sub_p4");
    const approvedEntry = before.entries.find((item) => item.nodeId === "n_teach_course");
    const returnedEntry = before.entries.find((item) => item.nodeId === "n_research_pub");
    if (!approvedEntry || !returnedEntry) throw new Error("sub_p4 entries missing");
    const originalApprovedAssessment = before.assessments.find(
      (item) => item.workloadEntryId === approvedEntry.id,
    );
    expect(originalApprovedAssessment?.status).toBe("approved");

    // Personnel cannot create new entries or modify approved entries while revision_required.
    as("u_p4");
    await expect(service.createEntry("sub_p4", "n_teach_course")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(service.updateEntry(approvedEntry.id, { note: "tamper" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(service.deleteEntry(approvedEntry.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(
      service.addAttachment(
        approvedEntry.id,
        "ev_course_table",
        new File(["doc"], "table.pdf", { type: "application/pdf" }),
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    // Personnel can correct the returned entry and resubmit.
    await service.updateEntry(returnedEntry.id, {
      note: "แนบหน้าแรกฉบับสมบูรณ์แล้ว",
    });
    await service.addAttachment(
      returnedEntry.id,
      "ev_pub_first",
      new File(["first page"], "first-page.pdf", { type: "application/pdf" }),
    );
    const resubmitted = await service.submitSubmission("sub_p4");
    expect(resubmitted.status).toBe("resubmitted");

    // Unaffected approved entry retains its assessment and score; previous review history is preserved.
    as("u_admin");
    const after = await service.getAdminAssessmentView("sub_p4");
    expect(after.assessments).toContainEqual(originalApprovedAssessment);
    expect(
      after.assessments.some(
        (item) => item.workloadEntryId === returnedEntry.id && item.status === "revision",
      ),
    ).toBe(true);
    const bundle = await service.getSubmissionBundle("sub_p4");
    expect(bundle.entries.find((item) => item.id === approvedEntry.id)?.review.decision).toBe(
      "approved",
    );
  });

  it("validates score ranges and rejects cross-submission / cross-owner references in reviewEntry", async () => {
    as("u_admin");
    const bundleP2 = await service.getSubmissionBundle("sub_p2");
    const speaker = bundleP2.entries.find((item) => item.nodeId === "n_service_speaker");
    const pub = bundleP2.entries.find((item) => item.nodeId === "n_research_pub");
    if (!speaker || !pub) throw new Error("sub_p2 entries missing");

    // Invalid scores rejected.
    await expect(
      service.reviewEntry(speaker.id, { decision: "approved", approvedScore: -1, comment: "bad" }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: Number.NaN,
        comment: "bad",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: 6,
        comment: "over max",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "rejected",
        approvedScore: 2,
        comment: "reject",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Cross-submission / cross-owner / cross-entry / forged reviewer references rejected.
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: 2,
        comment: "ok",
        submissionId: "sub_p3",
      } as unknown as Parameters<typeof service.reviewEntry>[1]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: 2,
        comment: "ok",
        userId: "u_p3",
      } as unknown as Parameters<typeof service.reviewEntry>[1]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: 2,
        comment: "ok",
        entryId: pub.id,
      } as unknown as Parameters<typeof service.reviewEntry>[1]),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEntry(speaker.id, {
        decision: "approved",
        approvedScore: 2,
        comment: "ok",
        reviewerId: "u_rev",
      } as unknown as Parameters<typeof service.reviewEntry>[1]),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("reviews individual evidence attachments independently with validation and history preservation", async () => {
    as("u_admin");
    const p2 = await service.getAdminAssessmentView("sub_p2");
    const p3 = await service.getAdminAssessmentView("sub_p3");
    const p2Course = p2.entries.find((item) => item.nodeId === "n_teach_course");
    const p2Pub = p2.entries.find((item) => item.nodeId === "n_research_pub");
    const p3Doc = p3.entries.find((item) => item.nodeId === "n_teach_doc");
    if (!p2Course?.attachments[0] || !p2Pub?.attachments[0] || !p3Doc?.attachments[0]) {
      throw new Error("seed attachments missing");
    }

    // Cross-entry and cross-submission attachment references rejected.
    await expect(
      service.reviewEvidence({
        submissionId: "sub_p2",
        entryId: p2Course.id,
        attachmentId: p2Pub.attachments[0].id,
        status: "verified",
        reason: "",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEvidence({
        submissionId: "sub_p2",
        entryId: p3Doc.id,
        attachmentId: p3Doc.attachments[0].id,
        status: "verified",
        reason: "",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.reviewEvidence({
        submissionId: "sub_p2",
        entryId: p2Course.id,
        attachmentId: p2Course.attachments[0].id,
        status: "rejected",
        reason: "   ",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Multi-cycle evidence reviews preserve previous records independently per attachment.
    const first = await service.reviewEvidence({
      submissionId: "sub_p2",
      entryId: p2Course.id,
      attachmentId: p2Course.attachments[0].id,
      status: "revision",
      reason: "เอกสารไม่ชัด",
    });
    as("u_p2");
    const failedEvidenceView = await service.getPersonnelWorkloadView("sub_p2");
    expect(failedEvidenceView.evidenceAssessments).toContainEqual({
      attachmentId: p2Course.attachments[0].id,
      status: "revision",
      reason: "เอกสารไม่ชัด",
    });

    as("u_admin");
    const second = await service.reviewEvidence({
      submissionId: "sub_p2",
      entryId: p2Course.id,
      attachmentId: p2Course.attachments[0].id,
      status: "verified",
      reason: "ตรวจสอบแล้วถูกต้อง",
    });
    expect(first.cycle).toBe(1);
    expect(second.cycle).toBe(2);
    expect(second.reviewerId).toBe("u_admin");
    expect(second.assessedAt).toBeTruthy();

    const adminView = await service.getAdminAssessmentView("sub_p2");
    expect(
      adminView.evidenceAssessments.filter(
        (item) => item.attachmentId === p2Course.attachments[0]?.id,
      ),
    ).toHaveLength(2);

    as("u_p2");
    const personnelView = await service.getPersonnelWorkloadView("sub_p2");
    expect(personnelView.evidenceAssessments).toEqual([
      {
        attachmentId: p2Course.attachments[0].id,
        status: "verified",
        reason: "",
      },
    ]);
    expect(JSON.stringify(personnelView.evidenceAssessments)).not.toContain("u_admin");
    expect(personnelView.evidenceAssessments[0]).not.toHaveProperty("assessedAt");
    expect(personnelView.evidenceAssessments[0]).not.toHaveProperty("reviewerId");

    as("u_p1");
    const otherPersonnelView = await service.getPersonnelWorkloadView("sub_p1");
    expect(otherPersonnelView.evidenceAssessments).not.toContainEqual(
      expect.objectContaining({ attachmentId: p2Course.attachments[0].id }),
    );
  });

  it("records actor, action, target, and timestamp in audit history for key events", async () => {
    as("u_admin");
    await service.setPeriodStatus("per_2570_1", "closed");
    await service.setPeriodStatus("per_2570_1", "open");

    const p2 = await service.getAdminAssessmentView("sub_p2");
    const target = p2.entries.find((item) => item.nodeId === "n_service_speaker");
    if (!target?.attachments[0]) throw new Error("seed entry missing");
    await service.reviewEvidence({
      submissionId: "sub_p2",
      entryId: target.id,
      attachmentId: target.attachments[0].id,
      status: "verified",
      reason: "ถูกต้อง",
    });
    await service.reviewEntry(target.id, {
      decision: "approved",
      approvedScore: 1,
      comment: "ปรับคะแนน",
    });

    as("u_p4");
    const p4 = await service.getPersonnelWorkloadView("sub_p4");
    const returned = p4.entries.find((item) => item.nodeId === "n_research_pub");
    if (!returned) throw new Error("returned entry missing");
    await service.updateEntry(returned.id, { note: "แก้ไขตามข้อเสนอแนะ" });
    await service.submitSubmission("sub_p4");

    as("u_admin");
    const events = await service.listAudit(50);
    expect(events[0]).toMatchObject({
      actorId: "u_p4",
      area: "submission",
      action: "submission.resubmit",
      targetType: "submission",
      targetId: "sub_p4",
    });
    expect(events[0]?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actorId: "u_p4",
          action: "submission.correct_entry",
          targetType: "entry",
          targetId: returned.id,
        }),
        expect.objectContaining({
          actorId: "u_admin",
          action: "review.score_entry",
          targetType: "entry",
          targetId: target.id,
        }),
        expect.objectContaining({
          actorId: "u_admin",
          action: "review.evidence",
          targetType: "attachment",
          targetId: target.attachments[0].id,
        }),
        expect.objectContaining({
          actorId: "u_admin",
          action: "period.reopen",
          targetType: "period",
          targetId: "per_2570_1",
        }),
        expect.objectContaining({
          actorId: "u_admin",
          action: "period.close",
          targetType: "period",
          targetId: "per_2570_1",
        }),
      ]),
    );
  });

  it("separates reset from AssessmentService and restricts reset operations to Admin", async () => {
    expect((service as unknown as { reset?: unknown }).reset).toBeUndefined();
    expect((getService() as unknown as { reset?: unknown }).reset).toBeUndefined();

    as("u_p1");
    await expect(resetMockService(service)).rejects.toMatchObject({ code: "FORBIDDEN" });
    as("");
    await expect(resetMockService(service)).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Application-facing resetPrototypeData rejects unauthenticated and Personnel users.
    const values = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return values.size;
      },
      clear: () => values.clear(),
      getItem: (key) => values.get(key) ?? null,
      key: (index) => [...values.keys()][index] ?? null,
      removeItem: (key) => void values.delete(key),
      setItem: (key, value) => void values.set(key, String(value)),
    };
    Object.defineProperty(window, "localStorage", { configurable: true, value: storage });

    await getAuthService().signOut();
    await expect(resetPrototypeData()).rejects.toMatchObject({ code: "FORBIDDEN" });

    await getAuthService().signIn({ username: "personnel1", password: "personnel123" });
    await expect(resetPrototypeData()).rejects.toMatchObject({ code: "FORBIDDEN" });

    await getAuthService().signOut();
    await getAuthService().signIn({ username: "admin", password: "admin123" });
    await expect(resetPrototypeData()).resolves.toBeUndefined();
    await getAuthService().signOut();
  });

  it("validates field types, select options, and constraints on updateEntry and submitSubmission", async () => {
    as("u_p1");
    const view = await service.getPersonnelWorkloadView("sub_p1");
    const course = view.entries.find((item) => item.nodeId === "n_teach_course");
    if (!course) throw new Error("seed course missing");

    // String for number field must be rejected and never coerced to 0.
    await expect(
      service.updateEntry(course.id, {
        values: { f_course_credit: "3" as unknown as number },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.updateEntry(course.id, {
        values: { f_course_credit: "" as unknown as number },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Invalid types for text field and out-of-range numbers must be rejected.
    await expect(
      service.updateEntry(course.id, {
        values: { f_course_code: 12345 as unknown as string },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      service.updateEntry(course.id, {
        values: { f_course_credit: 99 },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Invalid select option must be rejected.
    await expect(
      service.updateEntry(course.id, {
        values: { f_course_level: "invalid_option_id" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Stored values were never overwritten by failed writes.
    const reloaded = await service.getPersonnelWorkloadView("sub_p1");
    expect(reloaded.entries.find((item) => item.id === course.id)?.values).toEqual(course.values);

    // Invalid stored values are also rejected during submitSubmission.
    const kv = memoryKeyValueStore();
    const seed = buildSeed(1);
    const seedCourse = seed.workloadEntries.find(
      (item) => item.submissionId === "sub_p1" && item.nodeId === "n_teach_course",
    );
    const seedTrain = seed.workloadEntries.find(
      (item) => item.submissionId === "sub_p1" && item.nodeId === "n_teach_self",
    );
    if (!seedCourse || !seedTrain) throw new Error("seed entries missing");
    seedTrain.values["f_train_dates"] = { from: "2026-11-01", to: "2026-11-02" };
    seedTrain.attachments.push({
      id: "att_valid_cert",
      slotId: "ev_train_cert",
      name: "cert.pdf",
      size: 100,
      mime: "application/pdf",
      description: "",
      inlineUrl: null,
      uploadedAt: "2026-11-02T00:00:00.000Z",
    });
    seedCourse.values["f_course_level"] = "forged_option";
    kv.set(MOCK_DB_KEY, JSON.stringify(seed));
    const isolated = createMockService({ kv, files: memoryFileStore(), getActorId: () => "u_p1" });
    await expect(isolated.submitSubmission("sub_p1")).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("audits all draft and revision entry/attachment mutations without duplicates or Personnel leaks", async () => {
    // Draft workflow mutations.
    as("u_admin");
    const baselineAuditIds = new Set((await service.listAudit(200)).map((item) => item.id));

    as("u_p1");
    const created = await service.createEntry("sub_p1", "n_teach_doc");
    await service.updateEntry(created.id, {
      values: { f_doc_title: "คู่มือ", f_doc_course: "CS101" },
    });
    const afterAttach = await service.addAttachment(
      created.id,
      "ev_doc_file",
      new File(["pdf"], "doc.pdf", { type: "application/pdf" }),
    );
    const attachment = afterAttach.attachments[0];
    if (!attachment) throw new Error("attachment missing");
    await service.updateAttachment(created.id, attachment.id, "คำอธิบายไฟล์ใหม่");
    await service.removeAttachment(created.id, attachment.id);
    await service.deleteEntry(created.id);

    await expect(service.listAudit(50)).rejects.toMatchObject({ code: "FORBIDDEN" });

    as("u_admin");
    const draftEvents = (await service.listAudit(200)).filter(
      (item) => !baselineAuditIds.has(item.id),
    );
    expect(draftEvents).toHaveLength(6);
    expect(draftEvents.map((item) => item.action)).toEqual([
      "submission.delete_entry",
      "submission.remove_attachment",
      "submission.update_attachment",
      "submission.add_attachment",
      "submission.update_entry",
      "submission.create_entry",
    ]);
    for (const event of draftEvents) {
      expect(event.actorId).toBe("u_p1");
      expect(event.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(event.message.length).toBeGreaterThan(0);
    }

    // Revision workflow mutations (including attachment description changes).
    const revisionBaselineIds = new Set((await service.listAudit(200)).map((item) => item.id));
    as("u_p4");
    const p4View = await service.getPersonnelWorkloadView("sub_p4");
    const returned = p4View.entries.find((item) => item.nodeId === "n_research_pub");
    if (!returned) throw new Error("returned entry missing");

    await service.updateEntry(returned.id, { note: "แก้ไขข้อมูลแล้ว" });
    const withNewFile = await service.addAttachment(
      returned.id,
      "ev_pub_first",
      new File(["pdf"], "revised.pdf", { type: "application/pdf" }),
    );
    const addedAttachment = withNewFile.attachments.find((item) => item.name === "revised.pdf");
    if (!addedAttachment) throw new Error("added attachment missing");
    await service.updateAttachment(returned.id, addedAttachment.id, "หน้าแรกฉบับแก้ไข");
    await service.removeAttachment(returned.id, addedAttachment.id);
    await service.deleteEntry(returned.id);

    await expect(service.listAudit(50)).rejects.toMatchObject({ code: "FORBIDDEN" });

    as("u_admin");
    const revisionEvents = (await service.listAudit(200)).filter(
      (item) => !revisionBaselineIds.has(item.id),
    );
    expect(revisionEvents).toHaveLength(5);
    expect(revisionEvents.map((item) => item.action)).toEqual([
      "submission.correct_delete_entry",
      "submission.correct_remove_attachment",
      "submission.correct_attachment_description",
      "submission.correct_attachment",
      "submission.correct_entry",
    ]);
    expect(
      revisionEvents.find((item) => item.action === "submission.correct_attachment_description"),
    ).toMatchObject({
      actorId: "u_p4",
      targetType: "attachment",
      targetId: addedAttachment.id,
    });
  });
});
