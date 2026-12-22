import { Download, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/domain/format";
import type { Attachment } from "@/domain/types";
import { getService } from "@/services";

function kindOf(attachment: Attachment): "image" | "pdf" | "other" {
  if (attachment.mime.startsWith("image/")) return "image";
  if (attachment.mime === "application/pdf" || attachment.name.toLowerCase().endsWith(".pdf")) return "pdf";
  return "other";
}

export function AttachmentPreviewDialog({ attachment, onClose }: { attachment: Attachment | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!attachment) return;
    let cancelled = false;
    let created: string | null = null;
    setUrl(undefined);
    void getService()
      .getAttachmentUrl(attachment)
      .then((result) => {
        if (result?.startsWith("blob:")) created = result;
        if (!cancelled) setUrl(result);
        else if (created) URL.revokeObjectURL(created);
      })
      .catch(() => !cancelled && setUrl(null));
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [attachment]);

  const kind = attachment ? kindOf(attachment) : "other";
  return (
    <Dialog open={attachment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{attachment?.name}</DialogTitle>
          <DialogDescription>
            {attachment ? formatBytes(attachment.size) : ""}
            {attachment?.description ? ` · ${attachment.description}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-muted">
          {url === undefined && <Skeleton className="h-[60vh] w-full" />}
          {url === null && (
            <p className="p-10 text-center text-sm text-muted-foreground">ไม่พบไฟล์นี้ในเบราว์เซอร์เครื่องนี้</p>
          )}
          {url && kind === "image" && <img src={url} alt={attachment?.name ?? ""} className="mx-auto max-h-[70vh] object-contain" />}
          {url && kind === "pdf" && <iframe src={url} title={attachment?.name ?? "เอกสาร"} className="h-[70vh] w-full bg-card" />}
          {url && kind === "other" && (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <FileText className="size-10 text-muted-foreground" aria-hidden />
              <p className="text-sm text-muted-foreground">ไฟล์ประเภทนี้ไม่สามารถแสดงตัวอย่างได้ กรุณาดาวน์โหลดเพื่อเปิดดู</p>
            </div>
          )}
        </div>
        {url && attachment && (
          <a href={url} download={attachment.name} className={buttonVariants({ variant: "outline", className: "self-end" })}>
            <Download className="size-4" aria-hidden />
            ดาวน์โหลด
          </a>
        )}
      </DialogContent>
    </Dialog>
  );
}
