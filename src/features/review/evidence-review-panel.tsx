import { useState } from "react";
import { Check, Eye, X } from "lucide-react";
import { useAction } from "@/app/queries";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatBytes, formatDateTime } from "@/domain/format";
import type { Attachment, EvidenceAssessment, Id } from "@/domain/types";
import { getService } from "@/services";
import { ToneBadge } from "@/components/common/status-badge";

const STATUS: Record<
  EvidenceAssessment["status"],
  { label: string; tone: "neutral" | "success" | "danger" | "warning" }
> = {
  pending: { label: "ยังไม่ตรวจหลักฐาน", tone: "neutral" },
  verified: { label: "ตรวจสอบแล้ว", tone: "success" },
  rejected: { label: "ไม่ผ่าน", tone: "danger" },
  revision: { label: "ให้แก้ไข", tone: "warning" },
};

export function EvidenceReviewPanel({
  submissionId,
  entryId,
  attachments,
  history,
  onPreview,
  onSaved,
}: {
  submissionId: Id;
  entryId: Id;
  attachments: Attachment[];
  history: EvidenceAssessment[];
  onPreview: (attachment: Attachment) => void;
  onSaved: () => void;
}) {
  const { run } = useAction();
  const [busyId, setBusyId] = useState<Id | null>(null);
  const [rejecting, setRejecting] = useState<Attachment | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const latest = (attachmentId: Id) =>
    history
      .filter((item) => item.attachmentId === attachmentId)
      .sort((a, b) => b.cycle - a.cycle)[0];
  const decide = async (attachment: Attachment, status: "verified" | "rejected", why: string) => {
    setBusyId(attachment.id);
    const result = await run(
      () =>
        getService().reviewEvidence({
          submissionId,
          entryId,
          attachmentId: attachment.id,
          status,
          reason: why,
        }),
      "บันทึกผลการตรวจหลักฐานแล้ว",
    );
    setBusyId(null);
    if (result) {
      setRejecting(null);
      setReason("");
      setError(null);
      onSaved();
    } else setError("บันทึกผลไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองอีกครั้ง");
  };
  return (
    <section className="space-y-3" aria-label="การตรวจหลักฐาน">
      <h3 className="text-sm font-semibold">หลักฐานแนบ</h3>
      {attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">ไม่มีไฟล์หลักฐาน</p>
      ) : (
        attachments.map((attachment) => {
          const current = latest(attachment.id);
          const status = current?.status ?? "pending";
          return (
            <article
              key={attachment.id}
              className="rounded-md border bg-card p-3"
              aria-label={`หลักฐาน ${attachment.name}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{attachment.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatBytes(attachment.size)} · {attachment.mime}
                    {attachment.description ? ` · ${attachment.description}` : ""}
                  </p>
                  <div className="mt-2">
                    <ToneBadge tone={STATUS[status].tone}>{STATUS[status].label}</ToneBadge>
                  </div>
                  {current?.reason && (
                    <p className="mt-2 text-sm text-muted-foreground">เหตุผล: {current.reason}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => onPreview(attachment)}>
                    <Eye /> ดูไฟล์
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() => void decide(attachment, "verified", "")}
                  >
                    <Check /> ตรวจสอบแล้ว
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-destructive"
                    disabled={busyId !== null}
                    onClick={() => {
                      setRejecting(attachment);
                      setReason("");
                      setError(null);
                    }}
                  >
                    <X /> ไม่ผ่าน
                  </Button>
                </div>
              </div>
              <div className="mt-3 border-t pt-2">
                <p className="text-xs font-medium">ประวัติการตรวจหลักฐาน</p>
                {history.filter((item) => item.attachmentId === attachment.id).length === 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">ยังไม่มีประวัติ</p>
                ) : (
                  history
                    .filter((item) => item.attachmentId === attachment.id)
                    .sort((a, b) => a.cycle - b.cycle)
                    .map((item) => (
                      <p key={item.id} className="mt-1 text-xs text-muted-foreground">
                        {formatDateTime(item.assessedAt)} · {STATUS[item.status].label}
                        {item.reason ? ` · ${item.reason}` : ""}
                      </p>
                    ))
                )}
              </div>
            </article>
          );
        })
      )}
      <Dialog
        open={rejecting !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRejecting(null);
            setError(null);
          }
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!reason.trim()) {
                setError("กรุณาระบุเหตุผลที่หลักฐานไม่ผ่าน");
                return;
              }
              if (rejecting) void decide(rejecting, "rejected", reason.trim());
            }}
          >
            <DialogHeader>
              <DialogTitle>ไม่รับรองหลักฐาน</DialogTitle>
              <DialogDescription>{rejecting?.name}</DialogDescription>
            </DialogHeader>
            <FormField label="เหตุผล" required error={error}>
              {(props) => (
                <Textarea
                  {...props}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRejecting(null)}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="destructive" disabled={busyId !== null}>
                บันทึกผล
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
