import type { KnowledgeArticle, KnowledgeArticleType } from "@/domain/knowledge";

export function safeKnowledgeHref(value: string): string | null {
  try {
    const url = new URL(value.trim(), "https://knowledge.invalid");
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? value.trim() : null;
  } catch {
    return null;
  }
}

export const ARTICLE_TYPE_LABEL: Record<KnowledgeArticleType, string> = {
  news: "ข่าวประชาสัมพันธ์",
  guide: "คู่มือการใช้งาน",
  criteria: "หลักเกณฑ์การประเมิน",
  document: "เอกสารทั่วไป",
};

export const knowledgeKeys = {
  root: ["knowledge"] as const,
  articles: ["knowledge", "articles"] as const,
  categories: ["knowledge", "categories"] as const,
  article: (id: string) => ["knowledge", "article", id] as const,
  attachments: (id: string) => ["knowledge", "attachments", id] as const,
  cover: (id: string) => ["knowledge", "cover", id] as const,
};

export function articleStatus(article: KnowledgeArticle): {
  label: string;
  tone: "neutral" | "success" | "info";
} {
  if (article.archivedAt) return { label: "เก็บเข้าคลัง", tone: "info" };
  if (article.status === "published") return { label: "เผยแพร่แล้ว", tone: "success" };
  return { label: "ฉบับร่าง", tone: "neutral" };
}
