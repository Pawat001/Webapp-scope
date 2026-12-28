import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, ImagePlus, Trash2, Upload, X } from "lucide-react";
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
import { formatBytes } from "@/domain/format";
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
  const [savedArticle, setSavedArticle] = useState(article);
  const [title, setTitle] = useState(article?.title ?? "");
  const [type, setType] = useState<KnowledgeArticleType>(article?.type ?? "news");
  const [categoryId, setCategoryId] = useState(article?.categoryId ?? categories[0]?.id ?? "");
  const [richTextContent, setRichTextContent] = useState(article?.richTextContent ?? EMPTY_CONTENT);
  const [isFeatured, setIsFeatured] = useState(article?.isFeatured ?? false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{ file: File; error: string | null }>
  >([]);
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(
    null,
  );
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const activeArticle = savedArticle;
  const attachmentQuery = useQuery({
    queryKey: knowledgeKeys.attachments(activeArticle?.id ?? "new"),
    queryFn: () => getService().listKnowledgeAttachments(activeArticle?.id ?? ""),
    enabled: Boolean(activeArticle),
    retry: false,
  });

  const coverInputRef = useRef<HTMLInputElement>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverObjectUrl, setCoverObjectUrl] = useState<string | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const existingCoverQuery = useQuery({
    queryKey: knowledgeKeys.cover(activeArticle?.id ?? "new"),
    queryFn: () => getService().getArticleCover(activeArticle?.id ?? ""),
    enabled: Boolean(activeArticle?.coverImage),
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

  const showExistingCover =
    !coverFile && !removeExistingCover && Boolean(activeArticle?.coverImage);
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

  const selectAttachments = (files: File[]) => {
    if (files.length === 0) return;
    setPendingAttachments((current) => [
      ...current,
      ...files.map((file) => ({ file, error: null })),
    ]);
  };

  const uploadPendingAttachments = async (articleId: string) => {
    const queued = pendingAttachments;
    const failed: Array<{ file: File; error: string }> = [];
    let completed = 0;
    setUploadProgress({ completed: 0, total: queued.length });

    for (const item of queued) {
      try {
        await getService().addKnowledgeAttachment(articleId, item.file);
        completed += 1;
      } catch (error) {
        failed.push({ file: item.file, error: errorMessage(error) });
      }
      setUploadProgress({ completed, total: queued.length });
    }

    setPendingAttachments(failed);
    await queryClient.invalidateQueries({ queryKey: knowledgeKeys.attachments(articleId) });
    return { completed, failed };
  };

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
      const saved = activeArticle
        ? await getService().updateArticle(activeArticle.id, input)
        : await getService().createArticle(input);
      setSavedArticle(saved);
      let coverWarning: string | null = null;
      if (coverFile) {
        try {
          await getService().setArticleCover(saved.id, coverFile);
        } catch (error) {
          coverWarning = errorMessage(error);
        }
      } else if (activeArticle && removeExistingCover && activeArticle.coverImage) {
        try {
          await getService().removeArticleCover(saved.id);
        } catch (error) {
          coverWarning = errorMessage(error);
        }
      }
      if (pendingAttachments.length > 0) {
        const result = await uploadPendingAttachments(saved.id);
        if (result.failed.length > 0) {
          toast.success("บันทึกบทความเป็นร่างแล้ว");
          for (const item of result.failed) {
            toast.error(`${item.file.name}: ${item.error}`);
          }
          if (coverWarning) {
            toast.error(`บันทึกบทความแล้ว แต่จัดการภาพปกไม่สำเร็จ: ${coverWarning}`);
          }
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: knowledgeKeys.articles }),
            queryClient.invalidateQueries({ queryKey: knowledgeKeys.article(saved.id) }),
            queryClient.invalidateQueries({ queryKey: knowledgeKeys.cover(saved.id) }),
          ]);
          onSaved();
          return;
        }
      }
      if (publish) await getService().publishArticle(saved.id);
      toast.success(
        publish
          ? "บันทึกและเผยแพร่บทความแล้ว"
          : activeArticle
            ? "บันทึกบทความแล้ว"
            : "บันทึกบทความเป็นร่างแล้ว",
      );
      if (coverWarning) toast.error(`บันทึกบทความแล้ว แต่จัดการภาพปกไม่สำเร็จ: ${coverWarning}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.articles }),
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.article(saved.id) }),
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.cover(saved.id) }),
        queryClient.invalidateQueries({ queryKey: knowledgeKeys.attachments(saved.id) }),
      ]);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const retryPendingAttachments = async () => {
    if (!activeArticle || pendingAttachments.length === 0 || busy) return;
    setBusy(true);
    try {
      const result = await uploadPendingAttachments(activeArticle.id);
      if (result.completed > 0) toast.success(`เพิ่มไฟล์แนบแล้ว ${result.completed} ไฟล์`);
      for (const item of result.failed) toast.error(`${item.file.name}: ${item.error}`);
      if (result.failed.length === 0) onSaved();
    } catch (error) {
      toast.error(`อัปโหลดไฟล์แนบไม่สำเร็จ: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const requestArchive = () => {
    if (!activeArticle) return;
    setConfirm({
      title: "เก็บบทความเข้าคลัง?",
      description: `“${activeArticle.title}” จะไม่แสดงแก่บุคลากรอีก ไฟล์แนบและข้อมูลบทความจะยังคงอยู่`,
      confirmLabel: "เก็บเข้าคลัง",
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        setBusy(true);
        void getService()
          .archiveArticle(activeArticle.id)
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
              <DialogTitle>{activeArticle ? "แก้ไขบทความ" : "สร้างบทความ"}</DialogTitle>
              <DialogDescription>
                จัดเก็บเนื้อหาเป็น Rich Text JSON เพื่อให้แก้ไขต่อได้ และเผยแพร่เมื่อพร้อม
              </DialogDescription>
            </DialogHeader>

            {activeArticle && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">สถานะปัจจุบัน</span>
                <ToneBadge tone={activeArticle.status === "published" ? "success" : "neutral"}>
                  {activeArticle.status === "published" ? "เผยแพร่แล้ว" : "ฉบับร่าง"}
                </ToneBadge>
                {activeArticle.archivedAt && <ToneBadge tone="info">เก็บเข้าคลังแล้ว</ToneBadge>}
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
                  key={activeArticle?.id ?? "new-article"}
                  initialValue={richTextContent}
                  onChange={setRichTextContent}
                />
              )}
            </FormField>

            <section className="space-y-3 rounded-lg border p-4" aria-label="ไฟล์แนบบทความ">
              <div>
                <h3 className="text-sm font-semibold">ไฟล์แนบ</h3>
                {!activeArticle && (
                  <p className="text-xs text-muted-foreground">
                    เลือกไฟล์ไว้ก่อนได้ ระบบจะบันทึกบทความเป็นร่างและแนบไฟล์ให้อัตโนมัติ
                  </p>
                )}
              </div>
              {activeArticle ? (
                attachmentQuery.error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(attachmentQuery.error)}
                  </p>
                ) : (
                  <KnowledgeAttachments
                    articleId={activeArticle.id}
                    attachments={attachmentQuery.data ?? []}
                    canManage
                    onChanged={() =>
                      void queryClient.invalidateQueries({
                        queryKey: knowledgeKeys.attachments(activeArticle.id),
                      })
                    }
                  />
                )
              ) : null}
              {!activeArticle && (
                <Input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    selectAttachments(files);
                  }}
                />
              )}
              {!activeArticle && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => attachmentInputRef.current?.click()}
                >
                  <Upload /> เลือกไฟล์แนบ
                </Button>
              )}
              {pendingAttachments.length > 0 && (
                <div className="space-y-2">
                  {uploadProgress && (
                    <div
                      className="space-y-1.5"
                      role="progressbar"
                      aria-label="ความคืบหน้าการอัปโหลดไฟล์แนบ"
                      aria-valuemin={0}
                      aria-valuemax={uploadProgress.total}
                      aria-valuenow={uploadProgress.completed}
                    >
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{busy ? "กำลังอัปโหลดไฟล์แนบ" : "อัปโหลดไฟล์สำเร็จ"}</span>
                        <span>
                          {uploadProgress.completed}/{uploadProgress.total}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-[width]"
                          style={{
                            width: `${(uploadProgress.completed / uploadProgress.total) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <ul className="divide-y rounded-md border">
                    {pendingAttachments.map((item, index) => (
                      <li
                        key={`${item.file.name}-${item.file.lastModified}-${index}`}
                        className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                      >
                        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{item.file.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatBytes(item.file.size)}
                          </p>
                          {item.error && (
                            <p role="alert" className="text-xs text-destructive">
                              {item.error}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`นำไฟล์ ${item.file.name} ออกจากรายการ`}
                          disabled={busy}
                          onClick={() =>
                            setPendingAttachments((current) =>
                              current.filter((_, currentIndex) => currentIndex !== index),
                            )
                          }
                        >
                          <X />
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {activeArticle && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void retryPendingAttachments()}
                    >
                      <Upload />
                      {busy
                        ? `กำลังอัปโหลด ${uploadProgress?.completed ?? 0}/${uploadProgress?.total ?? 0}`
                        : "ลองอัปโหลดไฟล์ที่ค้างอีกครั้ง"}
                    </Button>
                  )}
                </div>
              )}
            </section>

            <DialogFooter className="flex-col gap-2 sm:flex-row">
              {activeArticle && activeArticle.archivedAt === null && (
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
                {activeArticle ? "บันทึกการแก้ไข" : "บันทึกเป็นร่าง"}
              </Button>
              {activeArticle &&
                activeArticle.status === "draft" &&
                activeArticle.archivedAt === null && (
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
