import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Lock, RefreshCw, UserCheck, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/app/queries";
import { useSession } from "@/app/session";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/common/page";
import { ToneBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/domain/format";
import type { EvaluationPeriod, PeriodRosterEntry } from "@/domain/types";
import { getService } from "@/services";

export function PeriodRosterDialog({
  period,
  onClose,
}: {
  period: EvaluationPeriod | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { users } = useSession();
  const [adjustTarget, setAdjustTarget] = useState<PeriodRosterEntry | null>(null);
  const [reason, setReason] = useState("");

  const roster = useQuery({
    queryKey: ["period-roster", period?.id],
    queryFn: () => getService().getPeriodRoster(period!.id),
    enabled: Boolean(period),
    retry: false,
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["period-roster", period?.id] });
  };

  const generateMutation = useMutation({
    mutationFn: () => getService().generatePeriodRoster(period!.id),
    onSuccess: async () => {
      toast.success("สร้างรายชื่อผู้มีสิทธิ์ประเมินแล้ว");
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const refreshMutation = useMutation({
    mutationFn: () => getService().refreshPeriodRoster(period!.id),
    onSuccess: async () => {
      toast.success("รีเฟรชรายชื่อผู้มีสิทธิ์ประเมินแล้ว");
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const adjustMutation = useMutation({
    mutationFn: (input: { userId: string; included: boolean; reason: string }) =>
      getService().adjustPeriodRosterEntry(period!.id, input),
    onSuccess: async () => {
      toast.success("ปรับรายชื่อผู้มีสิทธิ์ประเมินแล้ว");
      setAdjustTarget(null);
      setReason("");
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: () => getService().confirmPeriodRoster(period!.id),
    onSuccess: async () => {
      toast.success("ยืนยันรายชื่อผู้มีสิทธิ์ประเมินแล้ว");
      await invalidate();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const busy =
    generateMutation.isPending ||
    refreshMutation.isPending ||
    adjustMutation.isPending ||
    confirmMutation.isPending;

  const data = roster.data;
  const includedCount = data?.entries.filter((entry) => entry.included).length ?? 0;
  const confirmedByName =
    data?.confirmedBy &&
    (users.find((user) => user.id === data.confirmedBy)?.name ?? data.confirmedBy);

  return (
    <Dialog
      open={period !== null}
      onOpenChange={(open) => {
        if (!open) {
          setAdjustTarget(null);
          setReason("");
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>รายชื่อผู้มีสิทธิ์ประเมิน (Period Roster)</DialogTitle>
          <DialogDescription>
            {period
              ? `${period.name} · กลุ่มที่มีสิทธิ์: ${period.eligiblePersonnelCategories
                  .map((c) => (c === "academic" ? "สายวิชาการ" : "สายสนับสนุน"))
                  .join(", ")}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {roster.isPending ? (
          <LoadingBlock rows={6} />
        ) : roster.error ? (
          <ErrorState message={errorMessage(roster.error)} onRetry={() => void roster.refetch()} />
        ) : !data ? (
          <div className="space-y-4 py-2">
            <EmptyState
              icon={Users}
              title="ยังไม่ได้สร้างรายชื่อผู้มีสิทธิ์ประเมิน"
              description="สร้างรายชื่อจากข้อมูลบุคลากรที่ปฏิบัติงานและอยู่ในกลุ่มที่มีสิทธิ์ของรอบนี้"
            />
            <div className="flex justify-center">
              <Button type="button" disabled={busy} onClick={() => generateMutation.mutate()}>
                <Users className="size-4" aria-hidden />
                {generateMutation.isPending ? "กำลังสร้างรายชื่อ…" : "สร้างรายชื่อผู้มีสิทธิ์"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-4 py-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ToneBadge tone={data.status === "confirmed" ? "success" : "warning"}>
                    {data.status === "confirmed" ? "ยืนยันแล้ว (ล็อกรายชื่อ)" : "ฉบับร่าง"}
                  </ToneBadge>
                  <span className="text-sm font-medium">
                    ผู้มีสิทธิ์ {includedCount} / {data.entries.length} คน
                  </span>
                </div>
                {data.status === "confirmed" && data.confirmedAt && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="size-3.5" aria-hidden />
                    ยืนยันเมื่อ {formatDateTime(data.confirmedAt)} โดย {confirmedByName}
                  </p>
                )}
              </div>
              {data.status === "draft" && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => refreshMutation.mutate()}
                  >
                    <RefreshCw className="size-4" aria-hidden />
                    รีเฟรชรายชื่อ
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || includedCount === 0}
                    onClick={() => confirmMutation.mutate()}
                  >
                    <CheckCircle2 className="size-4" aria-hidden />
                    ยืนยันรายชื่อ
                  </Button>
                </div>
              )}
            </div>

            {adjustTarget && data.status === "draft" && (
              <div className="space-y-3 rounded-md border border-primary/30 bg-primary-soft/20 p-4">
                <p className="text-sm font-medium">
                  {adjustTarget.included ? "คัดออกจากรายชื่อ" : "นำกลับเข้าสู่รายชื่อ"}:{" "}
                  {adjustTarget.fullName}
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="roster-adjust-reason">เหตุผลการปรับรายชื่อ</Label>
                  <Input
                    id="roster-adjust-reason"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="ระบุเหตุผล (จำเป็น)"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setAdjustTarget(null);
                      setReason("");
                    }}
                  >
                    ยกเลิก
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !reason.trim()}
                    onClick={() =>
                      adjustMutation.mutate({
                        userId: adjustTarget.userId,
                        included: !adjustTarget.included,
                        reason: reason.trim(),
                      })
                    }
                  >
                    บันทึกการปรับรายชื่อ
                  </Button>
                </div>
              </div>
            )}

            <ul className="divide-y rounded-md border">
              {data.entries.map((entry) => (
                <li
                  key={entry.userId}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{entry.fullName}</span>
                      <Badge variant="outline">{entry.employeeId}</Badge>
                      <ToneBadge tone={entry.included ? "success" : "neutral"}>
                        {entry.included ? "มีสิทธิ์" : "คัดออก"}
                      </ToneBadge>
                      {entry.source === "manual" && <Badge variant="secondary">ปรับด้วยตนเอง</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {entry.facultyName ?? "-"} · {entry.branchName ?? "-"}
                    </p>
                    {entry.adjustmentReason && (
                      <p className="text-xs text-muted-foreground">
                        เหตุผล: {entry.adjustmentReason}
                      </p>
                    )}
                  </div>
                  {data.status === "draft" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setAdjustTarget(entry);
                        setReason("");
                      }}
                    >
                      {entry.included ? (
                        <>
                          <UserMinus className="size-4" aria-hidden />
                          คัดออก
                        </>
                      ) : (
                        <>
                          <UserCheck className="size-4" aria-hidden />
                          นำเข้า
                        </>
                      )}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
