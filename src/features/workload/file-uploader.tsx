import { Eye, FileText, ImageIcon, Trash2, Upload } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/app/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { formatBytes } from "@/domain/format";
import type { Attachment, Id } from "@/domain/types";
import type { PersonnelEvidenceAssessment } from "@/services";
import { acceptedExtensions, describeAccept, validateFile, type FileRule } from "@/domain/validation";
import { cn } from "@/lib/utils";
import { getService } from "@/services";
import { ToneBadge } from "@/components/common/status-badge";

export interface UploadSlot extends FileRule {
  id: Id;
  label: string;
  description: string;
  required: boolean;
  multiple: boolean;
}

interface Props {
  entryId: Id;
  slot: UploadSlot;
  attachments: Attachment[];
  evidenceAssessments: PersonnelEvidenceAssessment[];
  editable: boolean;
  error?: string | undefined;
  /** Called before any file call so unsaved typing is stored first. */
  beforeChange: () => Promise<boolean>;
  onAttachments: (attachments: Attachment[]) => void;
  onPreview: (attachment: Attachment) => void;
}

function AttachmentRow({ entryId, attachment, evidenceAssessment, editable, onAttachments, onPreview, beforeChange }: { entryId: Id; attachment: Attachment; evidenceAssessment?: PersonnelEvidenceAssessment | undefined } & Pick<Props, "editable" | "onAttachments" | "onPreview" | "beforeChange">) {
  const [description, setDescription] = useState(attachment.description);
  const [busy, setBusy] = useState(false);
  const Icon = attachment.mime.startsWith("image/") ? ImageIcon : FileText;
  const evidenceStatus = evidenceAssessment
    ? {
        pending: { label: "รอตรวจ", tone: "neutral" as const },
        verified: { label: "ผ่าน", tone: "success" as const },
        rejected: { label: "ไม่ผ่าน", tone: "danger" as const },
        revision: { label: "ขอแก้ไข", tone: "warning" as const },
      }[evidenceAssessment.status]
    : null;
  const call = async (work: () => Promise<{ attachments: Attachment[] }>) => {
    setBusy(true);
    try {
      if (await beforeChange()) onAttachments((await work()).attachments);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 basis-40">
        <button type="button" className="block max-w-full truncate text-left text-sm font-medium text-primary underline-offset-2 hover:underline" onClick={() => onPreview(attachment)}>
          {attachment.name}
        </button>
        <p className="text-xs text-muted-foreground">{formatBytes(attachment.size)}{!editable && attachment.description ? ` · ${attachment.description}` : ""}</p>
        {evidenceStatus && (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <ToneBadge tone={evidenceStatus.tone}>{evidenceStatus.label}</ToneBadge>
            {(evidenceAssessment?.status === "rejected" || evidenceAssessment?.status === "revision") &&
              evidenceAssessment.reason && (
                <p className="text-xs text-muted-foreground">เหตุผล: {evidenceAssessment.reason}</p>
              )}
          </div>
        )}
      </div>
      {editable && (
        <Input
          value={description}
          placeholder="คำอธิบายไฟล์ (ไม่บังคับ)"
          aria-label={`คำอธิบายของไฟล์ ${attachment.name}`}
          className="h-8 min-w-0 flex-1 basis-48 text-sm"
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => description !== attachment.description && void call(() => getService().updateAttachment(entryId, attachment.id, description))}
        />
      )}
      <div className="flex shrink-0 gap-1">
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`ดูตัวอย่าง ${attachment.name}`} onClick={() => onPreview(attachment)}><Eye /></Button>
        {editable && (
          <Button type="button" variant="ghost" size="icon" className="size-8 text-destructive hover:text-destructive" disabled={busy} aria-label={`ลบไฟล์ ${attachment.name}`} onClick={() => void call(() => getService().removeAttachment(entryId, attachment.id))}><Trash2 /></Button>
        )}
      </div>
    </li>
  );
}

/** One upload box: validates type and size, shows progress, lists and previews attached files. */
export function FileUploader({ entryId, slot, attachments, evidenceAssessments, editable, error, beforeChange, onAttachments, onPreview }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const mine = attachments.filter((a) => a.slotId === slot.id);
  const extensions = acceptedExtensions(slot.accept);

  const upload = async (files: File[]) => {
    const list = slot.multiple ? files : files.slice(0, 1);
    const rejected: string[] = [];
    if (list.length === 0 || !(await beforeChange())) return;
    for (const file of list) {
      const problem = validateFile(file, slot);
      if (problem) {
        rejected.push(problem);
        continue;
      }
      setProgress({ name: file.name, percent: 0 });
      try {
        const entry = await getService().addAttachment(entryId, slot.id, file, (percent) => setProgress({ name: file.name, percent }));
        onAttachments(entry.attachments);
      } catch (failure) {
        rejected.push(errorMessage(failure));
      }
    }
    setProgress(null);
    setProblems(rejected);
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (editable) void upload([...event.dataTransfer.files]);
  };

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">
          {slot.label}
          {slot.required ? <span className="ml-0.5 text-destructive" aria-hidden>*</span> : <span className="ml-1.5 text-xs font-normal text-muted-foreground">(ไม่บังคับ)</span>}
        </p>
        {slot.description && <p className="text-xs text-muted-foreground">{slot.description}</p>}
      </div>
      {mine.length > 0 && (
        <ul className="divide-y rounded-md border bg-card">
          {mine.map((a) => (
            <AttachmentRow key={a.id} entryId={entryId} attachment={a} evidenceAssessment={evidenceAssessments.find((assessment) => assessment.attachmentId === a.id)} editable={editable} beforeChange={beforeChange} onAttachments={onAttachments} onPreview={onPreview} />
          ))}
        </ul>
      )}
      {!editable && mine.length === 0 && <p className="text-sm text-muted-foreground">ไม่ได้แนบไฟล์</p>}
      {editable && (
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          className={cn(
            "flex flex-wrap items-center gap-3 rounded-md border border-dashed px-3 py-2.5 transition-colors",
            over ? "border-primary bg-primary-soft" : error ? "border-destructive/60" : "border-input",
          )}
        >
          <input
            ref={input}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            multiple={slot.multiple}
            accept={extensions.length ? extensions.map((e) => `.${e}`).join(",") : undefined}
            onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }}
          />
          <Button type="button" variant="outline" size="sm" disabled={progress !== null} onClick={() => input.current?.click()} aria-label={`${!slot.multiple && mine.length > 0 ? "เปลี่ยนไฟล์" : "เลือกไฟล์"}สำหรับ ${slot.label}`}>
            <Upload /> {!slot.multiple && mine.length > 0 ? "เปลี่ยนไฟล์" : slot.multiple && mine.length > 0 ? "เพิ่มไฟล์" : "เลือกไฟล์"}
          </Button>
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            หรือลากไฟล์มาวางที่นี่ · {describeAccept(slot.accept)} · ไม่เกิน {slot.maxSizeMb} MB{slot.multiple ? " ต่อไฟล์" : ""}
          </p>
        </div>
      )}
      {progress && (
        <div role="status" className="space-y-1">
          <p className="truncate text-xs text-muted-foreground">กำลังอัปโหลด {progress.name} · {progress.percent}%</p>
          <Progress value={progress.percent} className="h-1.5" aria-label={`ความคืบหน้าการอัปโหลด ${progress.name}`} />
        </div>
      )}
      {problems.map((problem) => <p key={problem} role="alert" className="text-xs font-medium text-destructive">{problem}</p>)}
      {error && problems.length === 0 && mine.length === 0 && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
