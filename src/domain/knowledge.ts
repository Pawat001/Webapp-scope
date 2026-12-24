import type { Id } from "./types";

export type KnowledgeArticleType = "news" | "guide" | "criteria" | "document";
export type KnowledgeArticleStatus = "draft" | "published";

export type KnowledgeJsonValue =
  string | number | boolean | null | KnowledgeJsonValue[] | { [key: string]: KnowledgeJsonValue };

export interface KnowledgeRichTextNode {
  type: string;
  attrs?: Record<string, KnowledgeJsonValue>;
  content?: KnowledgeRichTextNode[];
  marks?: Array<{ type: string; attrs?: Record<string, KnowledgeJsonValue> }>;
  text?: string;
}

/** JSON document shape suitable for common block-based rich-text editors. */
export interface KnowledgeRichTextDocument {
  type: "doc";
  content: KnowledgeRichTextNode[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJsonValue(value: unknown, ancestors: Set<object>, depth: number): boolean {
  if (depth > 100) return false;
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return true;
  }
  if (typeof value !== "object" || ancestors.has(value)) return false;
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    return false;
  }
  ancestors.add(value);
  const valid = Array.isArray(value)
    ? value.every((item) => isJsonValue(item, ancestors, depth + 1))
    : Object.values(value).every((item) => isJsonValue(item, ancestors, depth + 1));
  ancestors.delete(value);
  return valid;
}

function isRichTextNode(value: unknown, depth = 0): value is KnowledgeRichTextNode {
  if (
    depth > 100 ||
    !isRecord(value) ||
    typeof value["type"] !== "string" ||
    value["type"].length === 0
  ) {
    return false;
  }
  if ("text" in value && typeof value["text"] !== "string") return false;
  if ("attrs" in value && !isRecord(value["attrs"])) return false;
  if (
    "content" in value &&
    (!Array.isArray(value["content"]) ||
      !value["content"].every((node) => isRichTextNode(node, depth + 1)))
  ) {
    return false;
  }
  if (
    "marks" in value &&
    (!Array.isArray(value["marks"]) ||
      !value["marks"].every(
        (mark) =>
          isRecord(mark) &&
          typeof mark["type"] === "string" &&
          mark["type"].length > 0 &&
          (!("attrs" in mark) || isRecord(mark["attrs"])),
      ))
  ) {
    return false;
  }
  return true;
}

export function isKnowledgeRichTextDocument(value: unknown): value is KnowledgeRichTextDocument {
  if (
    !isRecord(value) ||
    value["type"] !== "doc" ||
    !Array.isArray(value["content"]) ||
    !value["content"].every((node) => isRichTextNode(node))
  ) {
    return false;
  }
  return isJsonValue(value, new Set(), 0);
}

export interface KnowledgeCategory {
  id: Id;
  name: string;
  description: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  createdBy: Id;
  updatedBy: Id;
}

/** Cover image metadata, stored separately from article attachments. */
export interface KnowledgeCoverImage {
  blobKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  uploadedBy: Id;
}

export const KNOWLEDGE_COVER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const KNOWLEDGE_COVER_MAX_BYTES = 5 * 1024 * 1024;
export const KNOWLEDGE_COVER_BLOB_PREFIX = "knowledge:cover:";

/** Cover blobs use a unique key per upload so replacing never overwrites the previous file. */
export function knowledgeCoverBlobKey(articleId: Id, coverId: Id): string {
  return `${KNOWLEDGE_COVER_BLOB_PREFIX}${articleId}:${coverId}`;
}

/** Returns a Thai error message when a candidate cover file fails the rules, otherwise null. */
export function knowledgeCoverFileError(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (typeof file.name !== "string" || file.name.trim().length === 0) return "ชื่อไฟล์ไม่ถูกต้อง";
  if (!(KNOWLEDGE_COVER_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "รองรับเฉพาะไฟล์ JPG, PNG และ WebP เท่านั้น";
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return "ไฟล์ภาพไม่ถูกต้อง";
  if (file.size > KNOWLEDGE_COVER_MAX_BYTES) return "ไฟล์ภาพมีขนาดเกิน 5 MB";
  return null;
}

export interface KnowledgeArticle {
  id: Id;
  title: string;
  type: KnowledgeArticleType;
  categoryId: Id;
  richTextContent: KnowledgeRichTextDocument;
  status: KnowledgeArticleStatus;
  isFeatured: boolean;
  attachmentIds: Id[];
  coverImage: KnowledgeCoverImage | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: Id;
  updatedBy: Id;
}

export interface KnowledgeAttachment {
  id: Id;
  articleId: Id;
  fileName: string;
  mimeType: string;
  size: number;
  blobKey: string;
  uploadedAt: string;
  uploadedBy: Id;
}

export interface KnowledgeCategoryInput {
  name: string;
  description: string;
  sortOrder: number;
}

export interface KnowledgeArticleInput {
  title: string;
  type: KnowledgeArticleType;
  categoryId: Id;
  richTextContent: KnowledgeRichTextDocument;
  isFeatured: boolean;
}
