import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
      if (publish) await getService().publishArticle(saved.id);
      toast.success(
        publish ? "บันทึกและเผยแพร่บทความแล้ว" : article ? "บันทึกบทความแล้ว" : "บันทึกบทความเป็นร่างแล้ว",
      );
      await queryClient.invalidateQueries({ queryKey: knowledgeKeys.root });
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
