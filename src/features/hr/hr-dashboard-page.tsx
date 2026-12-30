import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarOff, ShieldCheck } from "lucide-react";
import { errorMessage, usePeriods } from "@/app/queries";
import { useSession } from "@/app/session";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/common/page";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Id } from "@/domain/types";
import { getService, type HrDashboardCategoryFilter } from "@/services";
import {
  BranchProgressSection,
  MonitoringStatsGrid,
  PersonnelProgressTable,
  RosterUnavailableNotice,
} from "./monitoring-views";

export function HrDashboardPage() {
  const { hrScope } = useSession();
  const periodsQuery = usePeriods();

  const [selectedFacultyId, setSelectedFacultyId] = useState<Id>("");
  const [selectedPeriodId, setSelectedPeriodId] = useState<Id>("");
  const [categoryFilter, setCategoryFilter] = useState<HrDashboardCategoryFilter>("academic");
  const [branchFilter, setBranchFilter] = useState<string>("all");

  const activeFacultyId =
    hrScope.faculties.find((f) => f.id === selectedFacultyId)?.id ?? hrScope.faculties[0]?.id ?? "";

  const periods = periodsQuery.data ?? [];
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

  const dashboardQuery = useQuery({
    queryKey: ["hr-dashboard", activeFacultyId, activePeriodId, effectiveCategoryFilter],
    queryFn: () =>
      getService().getHrFacultyDashboard(activeFacultyId, activePeriodId, effectiveCategoryFilter),
    enabled: Boolean(activeFacultyId) && Boolean(activePeriodId),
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

  if (hrScope.faculties.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="แดชบอร์ดติดตามภาระงาน (HR ประจำคณะ)"
          description="ติดตามความคืบหน้าการส่งแบบประเมินภาระงานระดับคณะ"
        />
        <EmptyState
          icon={ShieldCheck}
          title="ไม่พบขอบเขตคณะที่ได้รับมอบหมาย"
          description="ติดต่อผู้ดูแลระบบส่วนกลางเพื่อขอมอบสิทธิ์ HR ประจำคณะ"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="แดชบอร์ดติดตามภาระงาน (HR ประจำคณะ)"
        description="ติดตามความคืบหน้าการส่งแบบประเมินของบุคลากรในคณะที่ได้รับมอบหมาย (ไม่แสดงคะแนนและบันทึกการตรวจ)"
      />

      <SectionCard title="ตัวกรองข้อมูลติดตาม">
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="hr-faculty-filter">คณะ</Label>
            <Select
              value={activeFacultyId}
              onValueChange={(value) => {
                setSelectedFacultyId(value);
                setBranchFilter("all");
              }}
            >
              <SelectTrigger id="hr-faculty-filter" aria-label="คณะ">
                <SelectValue placeholder="เลือกคณะ" />
              </SelectTrigger>
              <SelectContent>
                {hrScope.faculties.map((faculty) => (
                  <SelectItem key={faculty.id} value={faculty.id}>
                    {faculty.code} — {faculty.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hr-period-filter">รอบการประเมิน</Label>
            <Select
              value={activePeriodId}
              onValueChange={(value) => {
                setSelectedPeriodId(value);
                setBranchFilter("all");
              }}
            >
              <SelectTrigger id="hr-period-filter" aria-label="รอบการประเมิน">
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
            <Label htmlFor="hr-category-filter">กลุ่มบุคลากร</Label>
            <Select
              value={effectiveCategoryFilter}
              onValueChange={(value) => setCategoryFilter(value as HrDashboardCategoryFilter)}
            >
              <SelectTrigger id="hr-category-filter" aria-label="กลุ่มบุคลากร">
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
            <Label htmlFor="hr-branch-filter">สาขา/ภาควิชา</Label>
            <Select
              value={effectiveBranchFilter}
              onValueChange={setBranchFilter}
              disabled={dashboard?.rosterAvailability !== "confirmed"}
            >
              <SelectTrigger id="hr-branch-filter" aria-label="สาขา/ภาควิชา">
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

      {periodsQuery.isPending || dashboardQuery.isPending ? (
        <LoadingBlock rows={6} />
      ) : periodsQuery.error || dashboardQuery.error ? (
        <ErrorState
          message={errorMessage(periodsQuery.error ?? dashboardQuery.error)}
          onRetry={() => {
            void periodsQuery.refetch();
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
          title={dashboard.faculty.name}
          availability={dashboard.rosterAvailability}
        />
      ) : (
        <>
          <MonitoringStatsGrid counts={dashboard.counts} />
          <BranchProgressSection
            rows={dashboard.rows}
            rosterConfirmedAt={dashboard.rosterConfirmedAt}
          />
          <PersonnelProgressTable
            title={`รายชื่อผู้มีสิทธิ์ประเมิน — ${dashboard.faculty.name}`}
            rows={filteredRows}
          />
        </>
      )}
    </div>
  );
}
