import { Link } from "@tanstack/react-router";
import {
  CalendarPlus,
  CalendarRange,
  Copy,
  Layers,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { errorMessage, keys, useAction, usePeriods, useVersions } from "@/app/queries";
import { announcePublicationChange } from "@/app/publication-events";
import { useSession } from "@/app/session";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { FormField } from "@/components/common/form-field";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/common/page";
import { ToneBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/domain/format";
import type { EvaluationPeriod, PeriodStatus } from "@/domain/types";
import type { Tone } from "@/domain/workflow";
import { getService, type PeriodInput, type VersionSummary } from "@/services";
import { PeriodRosterDialog } from "./period-roster-dialog";

const PERIOD_STATUS: Record<PeriodStatus, { label: string; tone: Tone }> = {
  upcoming: { label: "ยังไม่เปิด", tone: "neutral" },
  open: { label: "เปิดรับข้อมูล", tone: "success" },
  closed: { label: "ปิดแล้ว", tone: "info" },
};

type PeriodDialog = { mode: "create" } | { mode: "edit"; period: EvaluationPeriod };
type VersionDialog =
  { mode: "create"; basedOn: VersionSummary | null } | { mode: "edit"; version: VersionSummary };

function PeriodFormDialog({
  state,
  versions,
  onClose,
  onSubmit,
}: {
  state: PeriodDialog | null;
  versions: VersionSummary[];
  onClose: () => void;
  onSubmit: (input: PeriodInput) => Promise<boolean>;
}) {
  const [form, setForm] = useState<PeriodInput>({
    name: "",
    startDate: "",
    endDate: "",
    versionId: "",
  });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!state) return;
    setTouched(false);
    setForm(
      state.mode === "edit"
        ? {
            name: state.period.name,
            startDate: state.period.startDate,
            endDate: state.period.endDate,
            versionId: state.period.versionId,
          }
        : { name: "", startDate: "", endDate: "", versionId: versions[0]?.id ?? "" },
    );
  }, [state, versions]);
  const errors = {
    name: form.name.trim() ? null : "กรุณาตั้งชื่อรอบการประเมิน",
    startDate: form.startDate ? null : "กรุณาเลือกวันเริ่มต้น",
    endDate: !form.endDate
      ? "กรุณาเลือกวันสิ้นสุด"
      : form.startDate && form.endDate < form.startDate
        ? "วันสิ้นสุดต้องอยู่หลังวันเริ่มต้น"
        : null,
    versionId: form.versionId ? null : "กรุณาเลือกฉบับเกณฑ์",
  };
  const invalid = Object.values(errors).some(Boolean);
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (invalid) return;
            setBusy(true);
            void onSubmit({ ...form, name: form.name.trim() }).then((ok) => {
              setBusy(false);
              if (ok) onClose();
            });
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>
              {state?.mode === "edit" ? "แก้ไขรอบการประเมิน" : "สร้างรอบการประเมิน"}
            </DialogTitle>
            <DialogDescription>
              รอบการประเมินจะใช้เกณฑ์ตามฉบับที่เลือก แบบประเมินในรอบนี้จะอ้างอิงเกณฑ์ฉบับนั้นตลอดไป
            </DialogDescription>
          </DialogHeader>
          <FormField label="ชื่อรอบการประเมิน" required error={touched ? errors.name : null}>
            {(c) => (
              <Input
                {...c}
                value={form.name}
                placeholder="เช่น รอบที่ 1 ปีงบประมาณ 2571"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="วันเริ่มต้น" required error={touched ? errors.startDate : null}>
              {(c) => (
                <Input
                  {...c}
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              )}
            </FormField>
            <FormField label="วันสิ้นสุด" required error={touched ? errors.endDate : null}>
              {(c) => (
                <Input
                  {...c}
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              )}
            </FormField>
          </div>
          <FormField label="ฉบับเกณฑ์ที่ใช้" required error={touched ? errors.versionId : null}>
            {(c) => (
              <Select
                value={form.versionId}
                onValueChange={(versionId) => setForm({ ...form, versionId })}
              >
                <SelectTrigger {...c}>
                  <SelectValue placeholder="เลือกฉบับเกณฑ์" />
                </SelectTrigger>
                <SelectContent>
                  {versions.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={busy}>
              {state?.mode === "edit" ? "บันทึก" : "สร้างรอบการประเมิน"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VersionFormDialog({
  state,
  onClose,
  onSubmit,
}: {
  state: VersionDialog | null;
  onClose: () => void;
  onSubmit: (input: { name: string; note: string }) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!state) return;
    setTouched(false);
    setName(
      state.mode === "edit"
        ? state.version.name
        : state.basedOn
          ? `${state.basedOn.name} (ปรับปรุง)`
          : "",
    );
    setNote(state.mode === "edit" ? state.version.note : "");
  }, [state]);
  const basedOn = state?.mode === "create" ? state.basedOn : null;
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (!name.trim()) return;
            setBusy(true);
            void onSubmit({ name: name.trim(), note: note.trim() }).then((ok) => {
              setBusy(false);
              if (ok) onClose();
            });
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>
              {state?.mode === "edit"
                ? "แก้ไขรายละเอียดฉบับเกณฑ์"
                : basedOn
                  ? "สร้างฉบับใหม่จากฉบับเดิม"
                  : "สร้างฉบับเกณฑ์เปล่า"}
            </DialogTitle>
            <DialogDescription>
              {state?.mode === "edit"
                ? "เปลี่ยนชื่อหรือบันทึกย่อของฉบับเกณฑ์"
                : basedOn
                  ? `คัดลอกเกณฑ์ที่ใช้งานอยู่ทั้งหมดจาก “${basedOn.name}” มาเป็นฉบับใหม่ การแก้ไขฉบับใหม่จะไม่กระทบฉบับเดิมและผลการประเมินที่ผ่านมา`
                  : "เริ่มจากฉบับว่างแล้วเพิ่มเกณฑ์เองทั้งหมด"}
            </DialogDescription>
          </DialogHeader>
          <FormField
            label="ชื่อฉบับเกณฑ์"
            required
            error={touched && !name.trim() ? "กรุณาตั้งชื่อฉบับเกณฑ์" : null}
          >
            {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} />}
          </FormField>
          <FormField label="บันทึกย่อ" help="เช่น สิ่งที่เปลี่ยนแปลงจากฉบับก่อน">
            {(c) => (
              <Textarea {...c} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={busy}>
              {state?.mode === "edit" ? "บันทึก" : "สร้างฉบับเกณฑ์"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PeriodsPage() {
  const { users } = useSession();
  const periods = usePeriods();
  const versions = useVersions();
  const { run, queryClient } = useAction();
  const summaryQueries = useQueries({
    queries: (periods.data ?? []).map((period) => ({
      queryKey: keys.summaries(period.id),
      queryFn: () => getService().listSubmissionSummaries(period.id),
      enabled: Boolean(periods.data),
      retry: false,
    })),
  });
  const [periodDialog, setPeriodDialog] = useState<PeriodDialog | null>(null);
  const [versionDialog, setVersionDialog] = useState<VersionDialog | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<EvaluationPeriod | null>(null);
  const [unpublishReason, setUnpublishReason] = useState("");
  const [publicationError, setPublicationError] = useState<string | null>(null);
  const [publicationBusyId, setPublicationBusyId] = useState<string | null>(null);
  const [rosterPeriod, setRosterPeriod] = useState<EvaluationPeriod | null>(null);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.periods }),
      queryClient.invalidateQueries({ queryKey: keys.versions }),
      queryClient.invalidateQueries({ queryKey: keys.audit }),
    ]);
  };
  const act = async (work: () => Promise<unknown>, success: string) => {
    const ok =
      (await run(async () => {
        await work();
        return true;
      }, success)) === true;
    if (ok) refresh();
    return ok;
  };

  if (periods.isLoading || versions.isLoading) return <LoadingBlock rows={8} />;
  const failure = periods.error ?? versions.error;
  if (failure) return <ErrorState message={errorMessage(failure)} onRetry={refresh} />;
  const versionList = versions.data ?? [];
  const versionName = (id: string) => versionList.find((v) => v.id === id)?.name ?? "—";
  const service = getService();
  const publishEligibility = (periodId: string) => {
    const query =
      summaryQueries[(periods.data ?? []).findIndex((period) => period.id === periodId)];
    if (!query?.data)
      return {
        ready: false,
        message: query?.error ? errorMessage(query.error) : "กำลังตรวจสอบสถานะแบบประเมิน…",
      };
    const submissions = query.data.map((summary) => summary.submission);
    if (
      submissions.some(
        (submission) => submission.status !== "approved" && submission.status !== "rejected",
      )
    )
      return { ready: false, message: "ยังมีแบบประเมินที่ดำเนินการไม่เสร็จ" };
    if (!submissions.some((submission) => submission.status === "approved"))
      return { ready: false, message: "ต้องมีแบบประเมินที่อนุมัติแล้วอย่างน้อย 1 ฉบับ" };
    return { ready: true, message: "พร้อมเผยแพร่ผล" };
  };
  const publish = async (period: EvaluationPeriod) => {
    setPublicationBusyId(period.id);
    setPublicationError(null);
    try {
      const updated = await service.publishPeriod(period.id);
      announcePublicationChange(updated.id);
      queryClient.setQueryData<EvaluationPeriod[]>(keys.periods, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      await refresh();
    } catch (error) {
      setPublicationError(errorMessage(error));
    } finally {
      setPublicationBusyId(null);
    }
  };
  const unpublish = async () => {
    if (!unpublishTarget || !unpublishReason.trim()) return;
    setPublicationBusyId(unpublishTarget.id);
    setPublicationError(null);
    try {
      const updated = await service.unpublishPeriod(unpublishTarget.id, unpublishReason.trim());
      announcePublicationChange(updated.id);
      queryClient.setQueryData<EvaluationPeriod[]>(keys.periods, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      await refresh();
      setUnpublishTarget(null);
      setUnpublishReason("");
    } catch (error) {
      setPublicationError(errorMessage(error));
    } finally {
      setPublicationBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="รอบและฉบับเกณฑ์"
        description="แต่ละรอบการประเมินผูกกับเกณฑ์หนึ่งฉบับ เมื่อปิดรอบแล้วเกณฑ์ฉบับนั้นจะถูกล็อก ผลการประเมินย้อนหลังจึงไม่เปลี่ยนแม้เกณฑ์ปัจจุบันจะถูกแก้ไข"
      />
      <div className="space-y-6">
        <SectionCard
          title="รอบการประเมิน"
          actions={
            <Button
              size="sm"
              onClick={() => setPeriodDialog({ mode: "create" })}
              disabled={versionList.length === 0}
            >
              <CalendarPlus /> สร้างรอบการประเมิน
            </Button>
          }
        >
          {periods.data?.length ? (
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>รอบการประเมิน</TableHead>
                  <TableHead>ช่วงเวลา</TableHead>
                  <TableHead>ฉบับเกณฑ์ที่ใช้</TableHead>
                  <TableHead className="w-36">สถานะ</TableHead>
                  <TableHead>การเผยแพร่ผล</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">การทำงาน</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {periods.data.map((period) => (
                  <TableRow key={period.id}>
                    <TableCell className="font-medium">{period.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(period.startDate)} – {formatDate(period.endDate)}
                    </TableCell>
                    <TableCell>{versionName(period.versionId)}</TableCell>
                    <TableCell>
                      <ToneBadge tone={PERIOD_STATUS[period.status].tone}>
                        {PERIOD_STATUS[period.status].label}
                      </ToneBadge>
                    </TableCell>
                    <TableCell>
                      {period.publishedAt ? (
                        <div className="space-y-1">
                          <ToneBadge tone="success">เผยแพร่แล้ว</ToneBadge>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(period.publishedAt)} ·{" "}
                            {users.find((user) => user.id === period.publishedBy)?.name ??
                              "ผู้ดูแลระบบ"}
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={publicationBusyId !== null}
                            onClick={() => {
                              setUnpublishTarget(period);
                              setUnpublishReason("");
                              setPublicationError(null);
                            }}
                          >
                            ยกเลิกเผยแพร่
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <ToneBadge tone="neutral">ยังไม่เผยแพร่</ToneBadge>
                          <p className="text-xs text-muted-foreground">
                            {publishEligibility(period.id).message}
                          </p>
                          <Button
                            size="sm"
                            disabled={
                              !publishEligibility(period.id).ready || publicationBusyId !== null
                            }
                            onClick={() => void publish(period)}
                          >
                            เผยแพร่ผล
                          </Button>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-1">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`การทำงานกับ ${period.name}`}
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setRosterPeriod(period)}>
                            <Users aria-hidden /> รายชื่อผู้มีสิทธิ์
                          </DropdownMenuItem>
                          {period.status === "upcoming" && (
                            <DropdownMenuItem
                              onSelect={() =>
                                void act(
                                  () => service.setPeriodStatus(period.id, "open"),
                                  `เปิด${period.name}แล้ว`,
                                )
                              }
                            >
                              เปิดรับข้อมูล
                            </DropdownMenuItem>
                          )}
                          {period.status === "open" && (
                            <DropdownMenuItem
                              onSelect={() =>
                                setConfirm({
                                  title: `ปิด${period.name}?`,
                                  description:
                                    "เมื่อปิดรอบแล้วจะเปิดใหม่ไม่ได้ และเกณฑ์ฉบับที่ใช้ในรอบนี้จะถูกล็อกเพื่อรักษาผลการประเมิน",
                                  confirmLabel: "ปิดรอบการประเมิน",
                                  onConfirm: () =>
                                    void act(
                                      () => service.setPeriodStatus(period.id, "closed"),
                                      `ปิด${period.name}แล้ว`,
                                    ),
                                })
                              }
                            >
                              ปิดรอบการประเมิน
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            disabled={period.status === "closed"}
                            onSelect={() => setPeriodDialog({ mode: "edit", period })}
                          >
                            <Pencil aria-hidden /> แก้ไข
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() =>
                              setConfirm({
                                title: `ลบ${period.name}?`,
                                description: "ลบได้เฉพาะรอบที่ยังไม่มีแบบประเมิน การลบไม่สามารถกู้คืนได้",
                                confirmLabel: "ลบ",
                                destructive: true,
                                onConfirm: () =>
                                  void act(
                                    () => service.deletePeriod(period.id),
                                    "ลบรอบการประเมินแล้ว",
                                  ),
                              })
                            }
                          >
                            <Trash2 aria-hidden /> ลบ
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={CalendarRange}
              title="ยังไม่มีรอบการประเมิน"
              description="สร้างรอบการประเมินเพื่อเปิดให้บุคลากรกรอกภาระงาน"
            />
          )}
        </SectionCard>

        <SectionCard
          title="ฉบับเกณฑ์"
          description="สร้างฉบับใหม่จากฉบับเดิมเมื่อต้องการปรับเกณฑ์สำหรับรอบถัดไป"
          actions={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setVersionDialog({ mode: "create", basedOn: null })}
            >
              <Plus /> สร้างฉบับเปล่า
            </Button>
          }
        >
          {versionList.length ? (
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>ฉบับเกณฑ์</TableHead>
                  <TableHead className="w-28">จำนวนเกณฑ์</TableHead>
                  <TableHead>ใช้กับรอบ</TableHead>
                  <TableHead className="w-32">แบบประเมิน</TableHead>
                  <TableHead className="w-32">สร้างเมื่อ</TableHead>
                  <TableHead className="w-56">
                    <span className="sr-only">การทำงาน</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {versionList.map((version) => (
                  <TableRow key={version.id}>
                    <TableCell>
                      <p className="flex items-center gap-2 font-medium">
                        {version.name}
                        {version.locked && (
                          <Lock className="size-3.5 text-muted-foreground" aria-label="ล็อกแล้ว" />
                        )}
                      </p>
                      {version.note && (
                        <p className="text-xs text-muted-foreground">{version.note}</p>
                      )}
                    </TableCell>
                    <TableCell>{version.nodeCount} ข้อ</TableCell>
                    <TableCell className="text-muted-foreground">
                      {version.periods.length
                        ? version.periods.map((p) => p.name).join(", ")
                        : "ยังไม่ได้ใช้"}
                    </TableCell>
                    <TableCell>{version.submissionCount} ฉบับ</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(version.createdAt)}
                    </TableCell>
                    <TableCell className="py-1.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="outline" size="sm" asChild>
                          <Link to="/criteria" search={{ version: version.id }}>
                            {version.locked ? "ดูเกณฑ์" : "แก้ไขเกณฑ์"}
                          </Link>
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`การทำงานกับ ${version.name}`}
                            >
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() =>
                                setVersionDialog({ mode: "create", basedOn: version })
                              }
                            >
                              <Copy aria-hidden /> สร้างฉบับใหม่จากฉบับนี้
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setVersionDialog({ mode: "edit", version })}
                            >
                              <Pencil aria-hidden /> แก้ไขชื่อและบันทึกย่อ
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() =>
                                setConfirm({
                                  title: `ลบ “${version.name}”?`,
                                  description:
                                    "ลบได้เฉพาะฉบับที่ยังไม่ได้ใช้กับรอบการประเมินใด เกณฑ์ทั้งหมดในฉบับนี้จะถูกลบถาวร",
                                  confirmLabel: "ลบ",
                                  destructive: true,
                                  onConfirm: () =>
                                    void act(
                                      () => service.deleteVersion(version.id),
                                      "ลบฉบับเกณฑ์แล้ว",
                                    ),
                                })
                              }
                            >
                              <Trash2 aria-hidden /> ลบ
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={Layers}
              title="ยังไม่มีฉบับเกณฑ์"
              description="สร้างฉบับเกณฑ์แรกเพื่อเริ่มกำหนดเกณฑ์การประเมิน"
            />
          )}
        </SectionCard>
      </div>

      <PeriodFormDialog
        state={periodDialog}
        versions={versionList}
        onClose={() => setPeriodDialog(null)}
        onSubmit={(input) =>
          periodDialog?.mode === "edit"
            ? act(() => service.updatePeriod(periodDialog.period.id, input), "บันทึกรอบการประเมินแล้ว")
            : act(() => service.createPeriod(input), "สร้างรอบการประเมินแล้ว")
        }
      />
      <VersionFormDialog
        state={versionDialog}
        onClose={() => setVersionDialog(null)}
        onSubmit={(input) =>
          versionDialog?.mode === "edit"
            ? act(() => service.updateVersion(versionDialog.version.id, input), "บันทึกฉบับเกณฑ์แล้ว")
            : act(
                () =>
                  service.createVersion({
                    ...input,
                    basedOnVersionId:
                      versionDialog?.mode === "create" ? (versionDialog.basedOn?.id ?? null) : null,
                  }),
                "สร้างฉบับเกณฑ์แล้ว",
              )
        }
      />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <PeriodRosterDialog period={rosterPeriod} onClose={() => setRosterPeriod(null)} />
      {publicationError && (
        <p role="alert" className="text-sm text-destructive">
          {publicationError}
        </p>
      )}
      <Dialog
        open={unpublishTarget !== null}
        onOpenChange={(open) => {
          if (!open && publicationBusyId === null) setUnpublishTarget(null);
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void unpublish();
            }}
          >
            <DialogHeader>
              <DialogTitle>ยกเลิกการเผยแพร่ผล</DialogTitle>
              <DialogDescription>
                {unpublishTarget?.name} · บุคลากรจะไม่สามารถดูผลได้หลังยกเลิกเผยแพร่
              </DialogDescription>
            </DialogHeader>
            <FormField
              label="เหตุผล"
              required
              error={
                unpublishTarget && !unpublishReason.trim() && publicationError
                  ? "กรุณาระบุเหตุผล"
                  : null
              }
            >
              {(props) => (
                <Textarea
                  {...props}
                  value={unpublishReason}
                  onChange={(event) => setUnpublishReason(event.target.value)}
                />
              )}
            </FormField>
            {publicationError && (
              <p role="alert" className="text-sm text-destructive">
                {publicationError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUnpublishTarget(null)}>
                ยกเลิก
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!unpublishReason.trim() || publicationBusyId !== null}
              >
                ยกเลิกเผยแพร่
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
