import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft, Pencil, Send, Star, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/app/queries";
import { useSession } from "@/app/session";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { EmptyState, ErrorState, LoadingBlock, PageHeader } from "@/components/common/page";
import { ToneBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/domain/format";
import { getService } from "@/services";
import { ARTICLE_TYPE_LABEL, articleStatus, knowledgeKeys } from "./knowledge-helpers";
import { KnowledgeArticleCover } from "./article-cover";
import { KnowledgeArticleEditor } from "./article-editor";
import { KnowledgeAttachments } from "./attachments";
import { RichTextContent } from "./rich-text";

export function KnowledgeArticlePage({ articleId }: { articleId: string }) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const articleQuery = useQuery({
    queryKey: knowledgeKeys.article(articleId),
    queryFn: () => getService().getArticleById(articleId),
    retry: false,
  });
  const categoriesQuery = useQuery({
    queryKey: knowledgeKeys.categories,
    queryFn: () => getService().listCategories(),
    retry: false,
  });
  const article = articleQuery.data;
  const attachmentQuery = useQuery({
    queryKey: knowledgeKeys.attachments(articleId),
    queryFn: () => getService().listKnowledgeAttachments(articleId),
    enabled: Boolean(article),
    retry: false,
  });
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const isAdmin = user?.role === "admin";
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: knowledgeKeys.root });
    await queryClient.invalidateQueries({ queryKey: knowledgeKeys.article(articleId) });
  };
  const act = async (work: () => Promise<unknown>, message: string) => {
    try {
      await work();
      toast.success(message);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  if (!user) return null;
  if (articleQuery.isLoading || categoriesQuery.isLoading) return <LoadingBlock rows={7} />;
  const failure = articleQuery.error ?? categoriesQuery.error;
  if (failure) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" asChild>
          <Link to="/knowledge">
            <ArrowLeft /> กลับศูนย์คู่มือฯ
          </Link>
        </Button>
        <ErrorState message={errorMessage(failure)} onRetry={() => void refresh()} />
      </div>
    );
  }
  if (!article) {
    return (
      <EmptyState
        icon={Archive}
        title="ไม่พบบทความ"
        action={
          <Button asChild>
            <Link to="/knowledge">กลับศูนย์คู่มือฯ</Link>
          </Button>
        }
      />
    );
  }

  const category = categoriesQuery.data?.find((item) => item.id === article.categoryId);
  const status = articleStatus(article);
  const archived = article.archivedAt !== null;

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/knowledge">
            <ArrowLeft /> กลับศูนย์คู่มือฯ
          </Link>
        </Button>
      </div>
      {article.coverImage && (
        <div className="mx-auto mb-5 max-w-4xl">
          <KnowledgeArticleCover articleId={article.id} hasCover variant="detail" />
        </div>
      )}
      <PageHeader
        title={article.title}
        description="ศูนย์คู่มือและประชาสัมพันธ์"
        actions={
          isAdmin ? (
            <>
              <Button variant="outline" onClick={() => setEditorOpen(true)}>
                <Pencil /> แก้ไข
              </Button>
              {!archived && article.status === "draft" && (
                <Button
                  onClick={() =>
                    void act(() => getService().publishArticle(article.id), "เผยแพร่บทความแล้ว")
                  }
                >
                  <Send /> เผยแพร่
                </Button>
              )}
              {!archived && article.status === "published" && (
                <Button
                  variant="outline"
                  onClick={() =>
                    void act(() => getService().unpublishArticle(article.id), "ยกเลิกการเผยแพร่แล้ว")
                  }
                >
                  <Undo2 /> ยกเลิกเผยแพร่
                </Button>
              )}
              <Button
                variant={article.isFeatured ? "secondary" : "outline"}
                onClick={() =>
                  void act(
                    () => getService().setFeatured(article.id, !article.isFeatured),
                    article.isFeatured ? "นำข่าวเด่นออกแล้ว" : "กำหนดเป็นข่าวเด่นแล้ว",
                  )
                }
              >
                <Star className={article.isFeatured ? "fill-current" : undefined} />
                {article.isFeatured ? "นำออกจากข่าวเด่น" : "กำหนดข่าวเด่น"}
              </Button>
              {!archived && (
                <Button
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={() =>
                    setConfirm({
                      title: "เก็บบทความเข้าคลัง?",
                      description: `“${article.title}” จะไม่แสดงแก่บุคลากรอีก ไฟล์แนบและข้อมูลบทความจะยังคงอยู่`,
                      confirmLabel: "เก็บเข้าคลัง",
                      destructive: true,
                      onConfirm: () => {
                        setConfirm(null);
                        void act(
                          () => getService().archiveArticle(article.id),
                          "เก็บบทความเข้าคลังแล้ว",
                        );
                      },
                    })
                  }
                >
                  <Archive /> เก็บเข้าคลัง
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="mx-auto max-w-4xl space-y-5">
        <section className="surface space-y-3 p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{ARTICLE_TYPE_LABEL[article.type]}</Badge>
            <Badge variant="secondary">{category?.name ?? "ไม่มีหมวดหมู่"}</Badge>
            {isAdmin && <ToneBadge tone={status.tone}>{status.label}</ToneBadge>}
            {article.isFeatured && (
              <Badge className="gap-1 bg-warning-soft text-warning">
                <Star className="size-3 fill-current" aria-hidden /> ข่าวเด่น
              </Badge>
            )}
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">เผยแพร่เมื่อ</dt>
              <dd>{formatDate(article.publishedAt)}</dd>
            </div>
            {isAdmin && (
              <div>
                <dt className="text-xs text-muted-foreground">แก้ไขล่าสุด</dt>
                <dd>{formatDate(article.updatedAt)}</dd>
              </div>
            )}
          </dl>
        </section>

        <article className="surface p-5 sm:p-8">
          <h2 className="mb-4 text-base font-semibold">เนื้อหาบทความ</h2>
          <RichTextContent content={article.richTextContent} />
        </article>

        <section className="surface space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="font-semibold">ไฟล์แนบ</h2>
            <p className="text-sm text-muted-foreground">
              {isAdmin ? "จัดการหรือดาวน์โหลดไฟล์ของบทความนี้" : "เปิดดูหรือดาวน์โหลดเอกสารประกอบ"}
            </p>
          </div>
          {attachmentQuery.error ? (
            <ErrorState
              message={errorMessage(attachmentQuery.error)}
              onRetry={() => void attachmentQuery.refetch()}
            />
          ) : attachmentQuery.isLoading ? (
            <LoadingBlock rows={2} />
          ) : (
            <KnowledgeAttachments
              articleId={article.id}
              attachments={attachmentQuery.data ?? []}
              canManage={isAdmin}
              onChanged={() => void attachmentQuery.refetch()}
            />
          )}
        </section>
      </div>

      {editorOpen && (
        <KnowledgeArticleEditor
          key={article.id}
          article={article}
          categories={categoriesQuery.data ?? []}
          onClose={() => setEditorOpen(false)}
          onSaved={() => void refresh()}
        />
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
