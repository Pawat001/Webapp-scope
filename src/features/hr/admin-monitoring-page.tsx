import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarOff, Users } from "lucide-react";
import { errorMessage, usePeriods } from "@/app/queries";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import { formatDate } from "@/domain/format";
import { getService, type HrDashboardCategoryFilter } from "@/services";
import {
  BranchProgressSection,
  MonitoringStatsGrid,
  PersonnelProgressTable,
  RosterUnavailableNotice,
} from "./monitoring-views";

export function AdminMonitoringPage() {
  const periodsQuery = usePeriods();
  const facultiesQuery = useQuery({
    queryKey: ["faculties"],
    queryFn: () => getService().listFaculties(),
  });

  const [selectedFacultyId, setSelectedFacultyId] = useState<string>("all");
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<HrDashboardCategoryFilter>("academic");
  const [branchFilter, setBranchFilter] = useState<string>("all");

  const periods = periodsQuery.data ?? [];
  const faculties = facultiesQuery.data ?? [];
  const activePeriod =
    periods.find((p) => p.id === selectedPeriodId) ??
    periods.find((p) => p.status === "open") ??
    periods[0];
  const activePeriodId = activePeriod?.id ?? "";

  const availableCategories = activePeriod?.eligiblePersonnelCategories ?? ["academic"];
  const effectiveCategoryFilter: HrDashboardCategoryFilter =
    categoryFilter === "all"
      ? availableCategories.length > 1
        ? "all"
        : availableCategories[0]!
      : availableCategories.includes(categoryFilter)
        ? categoryFilter
        : availableCategories[0]!;

  const scopeFacultyId = selectedFacultyId === "all" ? null : selectedFacultyId;

  const dashboardQuery = useQuery({
    queryKey: [
      "admin-monitoring-dashboard",
      activePeriodId,
      scopeFacultyId,
      effectiveCategoryFilter,
    ],
    queryFn: () =>
      getService().getAdminMonitoringDashboard(
        activePeriodId,
        scopeFacultyId,
        effectiveCategoryFilter,
      ),
    enabled: Boolean(activePeriodId),
    retry: false,
  });

  const dashboard = dashboardQuery.data;

  const branchOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of dashboard?.rows ?? []) {
      const key = row.branchId ?? "__none__";
      const label = row.branchName ?? "ไม่ระบุสาขา";
      if (!map.has(key)) map.set(key, label);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [dashboard?.rows]);

  const effectiveBranchFilter =
    branchFilter === "all" || branchOptions.some((b) => b.id === branchFilter)
      ? branchFilter
      : "all";

  const filteredRows = useMemo(() => {
    const rows = dashboard?.rows ?? [];
    if (effectiveBranchFilter === "all") return rows;
    return rows.filter((row) => (row.branchId ?? "__none__") === effectiveBranchFilter);
  }, [dashboard?.rows, effectiveBranchFilter]);

  const isLoading = periodsQuery.isPending || facultiesQuery.isPending || dashboardQuery.isPending;
  const loadError = periodsQuery.error ?? facultiesQuery.error ?? dashboardQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="แดชบอร์ดติดตามผลทั้งมหาวิทยาลัย (Admin)"
        description="ภาพรวมความคืบหน้าการส่งแบบประเมินทุกคณะและรายคณะ อ้างอิง Period Roster ที่ยืนยันแล้ว (ไม่แสดงคะแนนและบันทึกการตรวจ)"
      />

      <SectionCard title="ตัวกรองข้อมูลติดตาม">
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-faculty-filter">คณะ</Label>
            <Select
              value={selectedFacultyId}
              onValueChange={(value) => {
                setSelectedFacultyId(value);
                setBranchFilter("all");
              }}
            >
              <SelectTrigger id="admin-faculty-filter" aria-label="คณะ">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">ทุกคณะ (ทั้งมหาวิทยาลัย)</SelectItem>
                {faculties.map((faculty) => (
                  <SelectItem key={faculty.id} value={faculty.id}>
                    {faculty.code} — {faculty.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-period-filter">รอบการประเมิน</Label>
            <Select
              value={activePeriodId}
              onValueChange={(value) => {
                setSelectedPeriodId(value);
                setBranchFilter("all");
              }}
            >
              <SelectTrigger id="admin-period-filter" aria-label="รอบการประเมิน">
                <SelectValue placeholder="เลือกรอบการประเมิน" />
              </SelectTrigger>
              <SelectContent>
                {periods.map((period) => (
                  <SelectItem key={period.id} value={period.id}>
                    {period.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-category-filter">กลุ่มบุคลากร</Label>
            <Select
              value={effectiveCategoryFilter}
              onValueChange={(value) => setCategoryFilter(value as HrDashboardCategoryFilter)}
            >
              <SelectTrigger id="admin-category-filter" aria-label="กลุ่มบุคลากร">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableCategories.length > 1 && (
                  <SelectItem value="all">ทุกกลุ่มที่มีสิทธิ์ในรอบ</SelectItem>
                )}
                {availableCategories.includes("academic") && (
                  <SelectItem value="academic">สายวิชาการ</SelectItem>
                )}
                {availableCategories.includes("support") && (
                  <SelectItem value="support">สายสนับสนุน</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-branch-filter">สาขา/ภาควิชา</Label>
            <Select
              value={effectiveBranchFilter}
              onValueChange={setBranchFilter}
              disabled={scopeFacultyId === null || dashboard?.rosterAvailability !== "confirmed"}
            >
              <SelectTrigger id="admin-branch-filter" aria-label="สาขา/ภาควิชา">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">ทุกสาขาในคณะ</SelectItem>
                {branchOptions.map((branch) => (
                  <SelectItem key={branch.id} value={branch.id}>
                    {branch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </SectionCard>

      {isLoading ? (
        <LoadingBlock rows={6} />
      ) : loadError ? (
        <ErrorState
          message={errorMessage(loadError)}
          onRetry={() => {
            void periodsQuery.refetch();
            void facultiesQuery.refetch();
            void dashboardQuery.refetch();
          }}
        />
      ) : !dashboard ? (
        <EmptyState
          icon={CalendarOff}
          title="ไม่พบรอบการประเมิน"
          description="ยังไม่มีรอบการประเมินในระบบ"
        />
      ) : dashboard.rosterAvailability !== "confirmed" ? (
        <RosterUnavailableNotice
          title={dashboard.faculty?.name ?? "ภาพรวมทั้งมหาวิทยาลัย"}
          availability={dashboard.rosterAvailability}
        />
      ) : scopeFacultyId === null ? (
        <>
          <MonitoringStatsGrid counts={dashboard.counts} />
          <SectionCard
            title="เปรียบเทียบความคืบหน้ารายคณะ"
            description={
              dashboard.rosterConfirmedAt
                ? `อ้างอิงรายชื่อที่ยืนยันเมื่อ ${formatDate(dashboard.rosterConfirmedAt)}`
                : undefined
            }
          >
            {dashboard.facultySummaries.length === 0 ? (
              <div className="p-5">
                <EmptyState icon={Users} title="ไม่พบข้อมูลคณะ" description="ยังไม่มีคณะในระบบ" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>คณะ</TableHead>
                    <TableHead className="text-right">ผู้มีสิทธิ์</TableHead>
                    <TableHead className="text-right">อัตราการส่ง</TableHead>
                    <TableHead className="text-right">ยังไม่ส่ง</TableHead>
                    <TableHead className="text-right">ส่งแล้ว / กำลังตรวจ</TableHead>
                    <TableHead className="text-right">ขอแก้ไข / ส่งแก้ไขแล้ว</TableHead>
                    <TableHead className="text-right">อนุมัติ / ไม่อนุมัติ</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dashboard.facultySummaries.map((summary) => (
                    <TableRow key={summary.facultyId ?? "__none__"}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{summary.facultyName}</span>
                          {summary.facultyCode && (
                            <Badge variant="outline">{summary.facultyCode}</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.eligibleCount}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.submittedRatePercent}%
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.notYetSubmittedCount}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.submittedOrUnderReviewCount}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.revisionOrResubmittedCount}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {summary.counts.approvedOrRejectedCount}
                      </TableCell>
                      <TableCell className="text-right">
                        {summary.facultyId && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedFacultyId(summary.facultyId!);
                              setBranchFilter("all");
                            }}
                          >
                            ดูรายละเอียด
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SectionCard>
        </>
      ) : (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedFacultyId("all");
              setBranchFilter("all");
            }}
          >
            <ArrowLeft className="size-4" aria-hidden />
            กลับไปภาพรวมทุกคณะ
          </Button>
          <MonitoringStatsGrid counts={dashboard.counts} />
          <BranchProgressSection
            rows={dashboard.rows}
            rosterConfirmedAt={dashboard.rosterConfirmedAt}
          />
          <PersonnelProgressTable
            title={`รายชื่อผู้มีสิทธิ์ประเมิน — ${dashboard.faculty?.name ?? ""}`}
            rows={filteredRows}
          />
        </>
      )}
    </div>
  );
}
