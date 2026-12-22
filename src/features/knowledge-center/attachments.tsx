import { Download, Eye, FileText, Image, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatBytes } from "@/domain/format";
import type { Id } from "@/domain/types";
import type { KnowledgeAttachment } from "@/domain/knowledge";
import { errorMessage } from "@/app/queries";
import { getService } from "@/services";

function isPreviewable(attachment: KnowledgeAttachment): boolean {
  return attachment.mimeType.startsWith("image/") || attachment.mimeType === "application/pdf";
}

export function KnowledgeAttachments({
  articleId,
  attachments,
  canManage = false,
  onChanged,
}: {
  articleId: Id;
  attachments: KnowledgeAttachment[];
  canManage?: boolean;
  onChanged?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ attachment: KnowledgeAttachment; url: string } | null>(
    null,
  );
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const download = async (attachment: KnowledgeAttachment) => {
    try {
      const blob = await getService().getKnowledgeAttachment(articleId, attachment.id);
      if (!blob) throw new Error("ไม่พบไฟล์นี้ในเบราว์เซอร์");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const openPreview = async (attachment: KnowledgeAttachment) => {
    try {
      const blob = await getService().getKnowledgeAttachment(articleId, attachment.id);
      if (!blob) throw new Error("ไม่พบไฟล์นี้ในเบราว์เซอร์");
      setPreview({ attachment, url: URL.createObjectURL(blob) });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    let completed = 0;
    const errors: string[] = [];
    try {
      for (const file of files) {
        try {
          await getService().addKnowledgeAttachment(articleId, file);
          completed += 1;
        } catch (error) {
          errors.push(`${file.name}: ${errorMessage(error)}`);
        }
      }
      if (completed > 0) {
        toast.success(`เพิ่มไฟล์แนบแล้ว ${completed} ไฟล์`);
        onChanged?.();
      }
      for (const message of errors) toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (attachment: KnowledgeAttachment) => {
    setConfirm({
      title: "นำไฟล์แนบออกจากบทความ?",
      description: `ไฟล์ “${attachment.fileName}” จะถูกนำออกจากบทความ`,
      confirmLabel: "นำไฟล์ออก",
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        void getService()
          .removeKnowledgeAttachment(articleId, attachment.id)
          .then(() => {
            toast.success("นำไฟล์แนบออกแล้ว");
            onChanged?.();
          })
          .catch((error: unknown) => toast.error(errorMessage(error)));
      },
    });
  };

  return (
    <>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            ref={inputRef}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void upload(files);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload />
            {busy ? "กำลังอัปโหลด…" : "เพิ่มไฟล์แนบ"}
          </Button>
          <span className="text-xs text-muted-foreground">เลือกไฟล์ได้หลายรายการ</span>
        </div>
      )}
      {attachments.length === 0 ? (
        <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          ยังไม่มีไฟล์แนบ
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {attachments.map((attachment) => {
            const previewable = isPreviewable(attachment);
            const Icon = attachment.mimeType.startsWith("image/") ? Image : FileText;
            return (
              <li
                key={attachment.id}
                className="flex flex-wrap items-center gap-3 px-3 py-2.5 sm:px-4"
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{attachment.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {attachment.mimeType} · {formatBytes(attachment.size)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {previewable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`ดูตัวอย่าง ${attachment.fileName}`}
                      onClick={() => void openPreview(attachment)}
                    >
                      <Eye />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`ดาวน์โหลด ${attachment.fileName}`}
                    onClick={() => void download(attachment)}
                  >
                    <Download />
                  </Button>
                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      aria-label={`นำไฟล์ ${attachment.fileName} ออก`}
                      onClick={() => remove(attachment)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{preview?.attachment.fileName}</DialogTitle>
            <DialogDescription>
              {preview
                ? `${preview.attachment.mimeType} · ${formatBytes(preview.attachment.size)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-muted p-2">
            {preview?.attachment.mimeType.startsWith("image/") ? (
              <img
                src={preview.url}
                alt={preview.attachment.fileName}
                className="mx-auto max-h-[70vh] object-contain"
              />
            ) : preview ? (
              <iframe
                src={preview.url}
                title={preview.attachment.fileName}
                className="h-[70vh] w-full bg-card"
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
