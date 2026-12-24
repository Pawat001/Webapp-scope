import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { FormField } from "@/components/common/form-field";
import { ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  KnowledgeArticle,
  KnowledgeArticleInput,
  KnowledgeArticleType,
  KnowledgeCategory,
  KnowledgeRichTextDocument,
} from "@/domain/knowledge";
import { knowledgeCoverFileError } from "@/domain/knowledge";
import { errorMessage } from "@/app/queries";
import { getService } from "@/services";
import { KnowledgeAttachments } from "./attachments";
import { RichTextEditor } from "./rich-text";
import { knowledgeKeys } from "./knowledge-helpers";

const ARTICLE_TYPES: Array<{ value: KnowledgeArticleType; label: string }> = [
  { value: "news", label: "ข่าวประชาสัมพันธ์" },
  { value: "guide", label: "คู่มือการใช้งาน" },
  { value: "criteria", label: "หลักเกณฑ์การประเมิน" },
  { value: "document", label: "เอกสารทั่วไป" },
];

const EMPTY_CONTENT: KnowledgeRichTextDocument = { type: "doc", content: [] };

export function KnowledgeArticleEditor({
  article,
  categories,
  onClose,
  onSaved,
}: {
  article: KnowledgeArticle | null;
  categories: KnowledgeCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(article?.title ?? "");
  const [type, setType] = useState<KnowledgeArticleType>(article?.type ?? "news");
  const [categoryId, setCategoryId] = useState(article?.categoryId ?? categories[0]?.id ?? "");
  const [richTextContent, setRichTextContent] = useState(article?.richTextContent ?? EMPTY_CONTENT);
  const [isFeatured, setIsFeatured] = useState(article?.isFeatured ?? false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const attachmentQuery = useQuery({
    queryKey: knowledgeKeys.attachments(article?.id ?? "new"),
    queryFn: () => getService().listKnowledgeAttachments(article?.id ?? ""),
    enabled: Boolean(article),
    retry: false,
  });

  const coverInputRef = useRef<HTMLInputElement>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverObjectUrl, setCoverObjectUrl] = useState<string | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const existingCoverQuery = useQuery({
    queryKey: knowledgeKeys.cover(article?.id ?? "new"),
    queryFn: () => getService().getArticleCover(article?.id ?? ""),
    enabled: Boolean(article?.coverImage),
    retry: false,
  });
  const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!coverFile) {
      setCoverObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  useEffect(() => {
    const blob = existingCoverQuery.data;
    if (!blob) {
      setExistingCoverUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setExistingCoverUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [existingCoverQuery.data]);

  const showExistingCover = !coverFile && !removeExistingCover && Boolean(article?.coverImage);
  const coverPreviewSrc = coverFile ? coverObjectUrl : showExistingCover ? existingCoverUrl : null;
  const hasCover = Boolean(coverFile) || showExistingCover;

  const selectCover = (file: File | undefined) => {
    if (!file) return;
    const error = knowledgeCoverFileError({ name: file.name, type: file.type, size: file.size });
    if (error) {
      setCoverError(error);
      toast.error(error);
      return;
    }
    setCoverError(null);
    setCoverFile(file);
    setRemoveExistingCover(false);
  };
  const clearSelectedCover = () => {
    setCoverFile(null);
    setCoverError(null);
  };
  const removeCover = () => {
    setCoverFile(null);
    setCoverError(null);
    setRemoveExistingCover(true);
  };

  const errors = {
    title: title.trim() ? null : "กรุณาระบุชื่อบทความ",
    category: categories.some((category) => category.id === categoryId) ? null : "กรุณาเลือกหมวดหมู่",
  };
  const invalid = Object.values(errors).some(Boolean);

  const save = async (publish: boolean) => {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    try {
      const input: KnowledgeArticleInput = {
        title: title.trim(),
        type,
        categoryId,
        richTextContent,
        isFeatured,
      };
      const saved = article
        ? await getService().updateArticle(article.id, input)
        : await getService().createArticle(input);
      let coverWarning: string | null = null;
      if (coverFile) {
        try {
          await getService().setArticleCover(saved.id, coverFile);
        } catch (error) {
          coverWarning = errorMessage(error);
        }
      } else if (article && removeExistingCover && article.coverImage) {
        try {
          await getService().removeArticleCover(saved.id);
        } catch (error) {
          coverWarning = errorMessage(error);
        }
      }
      if (publish) await getService().publishArticle(saved.id);
      toast.success(
        publish ? "บันทึกและเผยแพร่บทความแล้ว" : article ? "บันทึกบทความแล้ว" : "บันทึกบทความเป็นร่างแล้ว",
      );
      if (coverWarning) toast.error(`บันทึกบทความแล้ว แต่จัดการภาพปกไม่สำเร็จ: ${coverWarning}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.articles }),
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.article(saved.id) }),
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.cover(saved.id) }),
      ]);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const requestArchive = () => {
    if (!article) return;
    setConfirm({
      title: "เก็บบทความเข้าคลัง?",
      description: `“${article.title}” จะไม่แสดงแก่บุคลากรอีก ไฟล์แนบและข้อมูลบทความจะยังคงอยู่`,
      confirmLabel: "เก็บเข้าคลัง",
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        setBusy(true);
        void getService()
          .archiveArticle(article.id)
          .then(async () => {
            toast.success("เก็บบทความเข้าคลังแล้ว");
            await queryClient.invalidateQueries({ queryKey: ["knowledge"] });
            onSaved();
            onClose();
          })
          .catch((error: unknown) => toast.error(errorMessage(error)))
          .finally(() => setBusy(false));
      },
    });
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save(false);
            }}
            className="space-y-5"
          >
            <DialogHeader>
              <DialogTitle>{article ? "แก้ไขบทความ" : "สร้างบทความ"}</DialogTitle>
              <DialogDescription>
                จัดเก็บเนื้อหาเป็น Rich Text JSON เพื่อให้แก้ไขต่อได้ และเผยแพร่เมื่อพร้อม
              </DialogDescription>
            </DialogHeader>

            {article && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">สถานะปัจจุบัน</span>
                <ToneBadge tone={article.status === "published" ? "success" : "neutral"}>
                  {article.status === "published" ? "เผยแพร่แล้ว" : "ฉบับร่าง"}
                </ToneBadge>
                {article.archivedAt && <ToneBadge tone="info">เก็บเข้าคลังแล้ว</ToneBadge>}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="ชื่อบทความ" required error={touched ? errors.title : null}>
                {(control) => (
                  <Input
                    {...control}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="ระบุชื่อบทความ"
                    maxLength={200}
                  />
                )}
              </FormField>
              <FormField label="ประเภทเนื้อหา" required>
                {(control) => (
                  <Select
                    value={type}
                    onValueChange={(value) => setType(value as KnowledgeArticleType)}
                  >
                    <SelectTrigger {...control}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ARTICLE_TYPES.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField label="หมวดหมู่" required error={touched ? errors.category : null}>
                {(control) => (
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger {...control}>
                      <SelectValue placeholder="เลือกหมวดหมู่" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <label className="flex items-center gap-2 self-end rounded-md border px-3 py-2 text-sm">
                <Checkbox
                  checked={isFeatured}
                  onCheckedChange={(checked) => setIsFeatured(checked === true)}
                  aria-label="กำหนดเป็นข่าวเด่น"
                />
                กำหนดเป็นข่าวเด่น
              </label>
            </div>

            <section className="space-y-3 rounded-lg border p-4" aria-label="ภาพปกบทความ">
              <div>
                <h3 className="text-sm font-semibold">ภาพปกบทความ</h3>
                <p className="text-xs text-muted-foreground">
                  รองรับไฟล์ JPG, PNG และ WebP ขนาดไม่เกิน 5 MB (ไม่บังคับ)
                </p>
              </div>
              <Input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  selectCover(file);
                }}
              />
              {hasCover && coverPreviewSrc ? (
                <img
                  src={coverPreviewSrc}
                  alt="ตัวอย่างภาพปก"
                  className="aspect-video w-full rounded-md border object-cover"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-md border border-dashed bg-muted text-xs text-muted-foreground">
                  {hasCover ? "กำลังโหลดภาพ…" : "ยังไม่มีภาพปก"}
                </div>
              )}
              {coverError && (
                <p role="alert" className="text-sm text-destructive">
                  {coverError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => coverInputRef.current?.click()}
                >
                  <ImagePlus />
                  {hasCover ? "เปลี่ยนภาพปก" : "เลือกภาพปก"}
                </Button>
                {coverFile && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={clearSelectedCover}
                  >
                    <X /> ยกเลิกภาพที่เลือก
                  </Button>
                )}
                {hasCover && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={busy}
                    onClick={removeCover}
                  >
                    <Trash2 /> นำภาพออก
                  </Button>
                )}
              </div>
            </section>

            <FormField label="เนื้อหา" required>
              {() => (
                <RichTextEditor
                  key={article?.id ?? "new-article"}
                  initialValue={richTextContent}
                  onChange={setRichTextContent}
                />
              )}
            </FormField>

            <section className="space-y-3 rounded-lg border p-4" aria-label="ไฟล์แนบบทความ">
              <div>
                <h3 className="text-sm font-semibold">ไฟล์แนบ</h3>
                {!article && (
                  <p className="text-xs text-muted-foreground">
                    บันทึกบทความก่อน แล้วจึงเพิ่มไฟล์แนบจากหน้ารายละเอียดบทความได้
                  </p>
                )}
              </div>
              {article ? (
                attachmentQuery.error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(attachmentQuery.error)}
                  </p>
                ) : (
                  <KnowledgeAttachments
                    articleId={article.id}
                    attachments={attachmentQuery.data ?? []}
                    canManage
                    onChanged={() =>
                      void queryClient.invalidateQueries({
                        queryKey: knowledgeKeys.attachments(article.id),
                      })
                    }
                  />
                )
              ) : null}
            </section>

            <DialogFooter className="flex-col gap-2 sm:flex-row">
              {article && article.archivedAt === null && (
                <Button
                  type="button"
                  variant="destructive"
                  className="sm:mr-auto"
                  disabled={busy}
                  onClick={requestArchive}
                >
                  เก็บเข้าคลัง
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                ยกเลิก
              </Button>
              <Button type="submit" disabled={busy || categories.length === 0}>
                {article ? "บันทึกการแก้ไข" : "บันทึกเป็นร่าง"}
              </Button>
              {article && article.status === "draft" && article.archivedAt === null && (
                <Button
                  type="button"
                  disabled={busy || categories.length === 0}
                  onClick={() => void save(true)}
                >
                  บันทึกและเผยแพร่
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
