import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  BookOpen,
  FilePlus2,
  FolderCog,
  Newspaper,
  Pencil,
  Search,
  Send,
  Star,
  Undo2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/app/queries";
import { useSession } from "@/app/session";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/common/page";
import { ToneBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/domain/format";
import type {
  KnowledgeArticle,
  KnowledgeArticleStatus,
  KnowledgeArticleType,
} from "@/domain/knowledge";
import { getService } from "@/services";
import { KnowledgeArticleEditor } from "./article-editor";
import { KnowledgeArticleCover } from "./article-cover";
import { KnowledgeCategoryManager } from "./category-manager";
import { ARTICLE_TYPE_LABEL, articleStatus, knowledgeKeys } from "./knowledge-helpers";

type ArticleTypeFilter = "all" | KnowledgeArticleType;
type ArticleStatusFilter = "all" | KnowledgeArticleStatus | "archived";

export function KnowledgePage() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const articles = useQuery({
    queryKey: knowledgeKeys.articles,
    queryFn: () => getService().listArticles(),
    retry: false,
  });
  const categories = useQuery({
    queryKey: knowledgeKeys.categories,
    queryFn: () => getService().listCategories(),
    retry: false,
  });
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<ArticleTypeFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<ArticleStatusFilter>("all");
  const [editorArticle, setEditorArticle] = useState<KnowledgeArticle | null | undefined>(
    undefined,
  );
  const [editorKey, setEditorKey] = useState(0);
  const [manageCategories, setManageCategories] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const isAdmin = user?.role === "admin";

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: knowledgeKeys.root });
  };
  const act = async (work: () => Promise<unknown>, success: string) => {
    try {
      await work();
      toast.success(success);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const visibleArticles = useMemo(() => {
    const list = articles.data ?? [];
    const query = search.trim().toLocaleLowerCase();
    return list.filter((article) => {
      const matchesSearch = !query || article.title.toLocaleLowerCase().includes(query);
      const matchesType = typeFilter === "all" || article.type === typeFilter;
      const matchesCategory = categoryFilter === "all" || article.categoryId === categoryFilter;
      const matchesStatus =
        !isAdmin ||
        statusFilter === "all" ||
        (statusFilter === "archived"
          ? article.archivedAt !== null
          : article.archivedAt === null && article.status === statusFilter);
      return matchesSearch && matchesType && matchesCategory && matchesStatus;
    });
  }, [articles.data, search, typeFilter, categoryFilter, statusFilter, isAdmin]);

  if (!user) return null;
  if (articles.isLoading || categories.isLoading) return <LoadingBlock rows={8} />;
  const failure = articles.error ?? categories.error;
  if (failure) return <ErrorState message={errorMessage(failure)} onRetry={refresh} />;

  const categoryList = categories.data ?? [];
  const articleList = articles.data ?? [];
  const archivedCount = articleList.filter((article) => article.archivedAt !== null).length;
  const draftCount = articleList.filter(
    (article) => article.status === "draft" && article.archivedAt === null,
  ).length;
  const publishedCount = articleList.filter(
    (article) => article.status === "published" && article.archivedAt === null,
  ).length;
  const resetFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setCategoryFilter("all");
    setStatusFilter("all");
  };
  const openEditor = (article: KnowledgeArticle | null) => {
    setEditorKey((key) => key + 1);
    setEditorArticle(article);
  };
  const requestArchive = (article: KnowledgeArticle) => {
    setConfirm({
      title: "เก็บบทความเข้าคลัง?",
      description: `“${article.title}” จะไม่แสดงแก่บุคลากรอีก ไฟล์แนบและข้อมูลบทความจะยังคงอยู่`,
      confirmLabel: "เก็บเข้าคลัง",
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        void act(() => getService().archiveArticle(article.id), "เก็บบทความเข้าคลังแล้ว");
      },
    });
  };

  return (
    <>
      <PageHeader
        title="ศูนย์คู่มือและประชาสัมพันธ์"
        description={
          isAdmin
            ? "จัดการข่าว คู่มือ หลักเกณฑ์ และเอกสารสำหรับบุคลากร"
            : "ค้นหาข่าว คู่มือ หลักเกณฑ์ และเอกสารที่เผยแพร่สำหรับบุคลากร"
        }
        actions={
          isAdmin ? (
            <>
              <Button variant="outline" onClick={() => setManageCategories(true)}>
                <FolderCog /> จัดการหมวดหมู่
              </Button>
              <Button onClick={() => openEditor(null)} disabled={categoryList.length === 0}>
                <FilePlus2 /> สร้างบทความ
              </Button>
            </>
          ) : undefined
        }
      />

      {isAdmin && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div className="surface p-4">
            <p className="text-xs font-medium text-muted-foreground">เผยแพร่แล้ว</p>
            <p className="tabular mt-1 text-2xl font-semibold">{publishedCount}</p>
          </div>
          <div className="surface p-4">
            <p className="text-xs font-medium text-muted-foreground">ฉบับร่าง</p>
            <p className="tabular mt-1 text-2xl font-semibold">{draftCount}</p>
          </div>
          <div className="surface p-4">
            <p className="text-xs font-medium text-muted-foreground">เก็บเข้าคลัง</p>
            <p className="tabular mt-1 text-2xl font-semibold">{archivedCount}</p>
          </div>
        </div>
      )}

      <SectionCard
        title={isAdmin ? "รายการเนื้อหาทั้งหมด" : "เนื้อหาที่เผยแพร่"}
        description={`${visibleArticles.length} รายการ`}
      >
        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_12rem_13rem_12rem_auto]">
          <div className="relative sm:col-span-2 xl:col-span-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ค้นหาชื่อบทความ"
              aria-label="ค้นหาชื่อบทความ"
              className="pl-9"
            />
          </div>
          <Select
            value={typeFilter}
            onValueChange={(value) => setTypeFilter(value as ArticleTypeFilter)}
          >
            <SelectTrigger aria-label="กรองตามประเภท">
              <SelectValue placeholder="ทุกประเภท" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกประเภท</SelectItem>
              {Object.entries(ARTICLE_TYPE_LABEL).map(([type, label]) => (
                <SelectItem key={type} value={type}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger aria-label="กรองตามหมวดหมู่">
              <SelectValue placeholder="ทุกหมวดหมู่" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกหมวดหมู่</SelectItem>
              {categoryList.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {isAdmin ? (
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as ArticleStatusFilter)}
            >
              <SelectTrigger aria-label="กรองตามสถานะ">
                <SelectValue placeholder="ทุกสถานะ" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">ทุกสถานะ</SelectItem>
                <SelectItem value="draft">ฉบับร่าง</SelectItem>
                <SelectItem value="published">เผยแพร่แล้ว</SelectItem>
                <SelectItem value="archived">เก็บเข้าคลัง</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <div className="hidden xl:block" />
          )}
          <Button
            type="button"
            variant="ghost"
            className="justify-self-start"
            onClick={resetFilters}
            disabled={
              !search && typeFilter === "all" && categoryFilter === "all" && statusFilter === "all"
            }
          >
            <X /> ล้างตัวกรอง
          </Button>
        </div>

        {categoryList.length === 0 && isAdmin && (
          <div className="border-b bg-warning-soft px-4 py-3 text-sm text-warning">
            เพิ่มหมวดหมู่ก่อนสร้างบทความ
          </div>
        )}

        {visibleArticles.length === 0 ? (
          <EmptyState
            icon={
              search || typeFilter !== "all" || categoryFilter !== "all" || statusFilter !== "all"
                ? Search
                : BookOpen
            }
            title={
              articleList.length === 0
                ? isAdmin
                  ? "ยังไม่มีบทความ"
                  : "ยังไม่มีเนื้อหาที่เผยแพร่"
                : "ไม่พบบทความที่ตรงกับตัวกรอง"
            }
            description={
              articleList.length === 0
                ? isAdmin
                  ? "สร้างบทความฉบับร่างหรือเพิ่มหมวดหมู่เพื่อเริ่มต้น"
                  : "เมื่อมีการเผยแพร่คู่มือหรือข่าว เนื้อหาจะแสดงที่นี่"
                : "ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
            }
            action={
              articleList.length === 0 && isAdmin ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => setManageCategories(true)}>
                    <FolderCog /> จัดการหมวดหมู่
                  </Button>
                  <Button onClick={() => openEditor(null)} disabled={categoryList.length === 0}>
                    <FilePlus2 /> สร้างบทความ
                  </Button>
                </div>
              ) : visibleArticles.length === 0 && articleList.length > 0 ? (
                <Button variant="outline" onClick={resetFilters}>
                  ล้างตัวกรอง
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-3 p-4 lg:grid-cols-2" aria-label="รายการบทความ">
            {visibleArticles.map((article) => {
              const status = articleStatus(article);
              const category = categoryList.find((item) => item.id === article.categoryId);
              return (
                <li key={article.id} className="surface flex min-w-0 flex-col overflow-hidden">
                  <KnowledgeArticleCover
                    articleId={article.id}
                    hasCover={Boolean(article.coverImage)}
                    variant="card"
                  />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                        {article.type === "news" ? (
                          <Newspaper className="size-4" aria-hidden />
                        ) : (
                          <BookOpen className="size-4" aria-hidden />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/knowledge/$articleId"
                          params={{ articleId: article.id }}
                          className="font-semibold leading-snug text-foreground underline-offset-2 hover:text-primary hover:underline"
                        >
                          {article.title}
                        </Link>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{ARTICLE_TYPE_LABEL[article.type]}</Badge>
                          <Badge variant="secondary">{category?.name ?? "ไม่มีหมวดหมู่"}</Badge>
                          {isAdmin && <ToneBadge tone={status.tone}>{status.label}</ToneBadge>}
                          {article.isFeatured && (
                            <Badge className="gap-1 bg-warning-soft text-warning">
                              <Star className="size-3 fill-current" aria-hidden /> ข่าวเด่น
                            </Badge>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {isAdmin ? "แก้ไขล่าสุด" : "เผยแพร่เมื่อ"}{" "}
                          {formatDate(isAdmin ? article.updatedAt : article.publishedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/knowledge/$articleId" params={{ articleId: article.id }}>
                          เปิดรายละเอียด
                        </Link>
                      </Button>
                      {isAdmin && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditor(article)}
                            aria-label={`แก้ไข ${article.title}`}
                          >
                            <Pencil /> แก้ไข
                          </Button>
                          {article.archivedAt === null && article.status === "draft" && (
                            <Button
                              size="sm"
                              onClick={() =>
                                void act(
                                  () => getService().publishArticle(article.id),
                                  "เผยแพร่บทความแล้ว",
                                )
                              }
                            >
                              <Send /> เผยแพร่
                            </Button>
                          )}
                          {article.archivedAt === null && article.status === "published" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void act(
                                  () => getService().unpublishArticle(article.id),
                                  "ยกเลิกการเผยแพร่แล้ว",
                                )
                              }
                            >
                              <Undo2 /> ยกเลิกเผยแพร่
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant={article.isFeatured ? "secondary" : "outline"}
                            onClick={() =>
                              void act(
                                () => getService().setFeatured(article.id, !article.isFeatured),
                                article.isFeatured ? "นำข่าวเด่นออกแล้ว" : "กำหนดเป็นข่าวเด่นแล้ว",
                              )
                            }
                          >
                            <Star className="size-4" />
                            {article.isFeatured ? "นำออกจากข่าวเด่น" : "กำหนดข่าวเด่น"}
                          </Button>
                          {article.archivedAt === null && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => requestArchive(article)}
                            >
                              <Archive /> เก็บเข้าคลัง
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {editorArticle !== undefined && (
        <KnowledgeArticleEditor
          key={`${editorKey}-${editorArticle?.id ?? "new"}`}
          article={editorArticle}
          categories={categoryList}
          onClose={() => setEditorArticle(undefined)}
          onSaved={refresh}
        />
      )}
      <KnowledgeCategoryManager
        open={manageCategories}
        categories={categoryList}
        onClose={() => setManageCategories(false)}
        onChanged={refresh}
      />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
