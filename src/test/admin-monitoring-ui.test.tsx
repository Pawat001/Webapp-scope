import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/app/app-shell";
import { RoleGate } from "@/components/common/page";
import { AdminMonitoringPage } from "@/features/hr/admin-monitoring-page";
import { getAuthService, getService } from "@/services";
import { buildSeed } from "@/services/mock/seed";

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => {
    const { queryClient } = root.useRouteContext();
    return (
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <Outlet />
        </AppShell>
      </QueryClientProvider>
    );
  },
});

const homeRoute = createRoute({
  getParentRoute: () => root,
  path: "/",
  component: () => <div data-testid="home-page">หน้าหลัก</div>,
});

const monitoringRoute = createRoute({
  getParentRoute: () => root,
  path: "/admin-monitoring",
  component: () => (
    <RoleGate roles={["admin"]}>
      <AdminMonitoringPage />
    </RoleGate>
  ),
});

const tree = root.addChildren([homeRoute, monitoringRoute]);

function installStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() {
        return values.size;
      },
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      key: (i: number) => [...values.keys()][i] ?? null,
      removeItem: (key: string) => void values.delete(key),
      setItem: (key: string, value: string) => void values.set(key, value),
    },
  });
}

function renderAdminMonitoring() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/admin-monitoring"] }),
  });
  return render(<RouterProvider router={router} />);
}

beforeEach(() => {
  installStorage();
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
});

describe("Admin university-wide monitoring UI", () => {
  it("shows missing notice, faculty comparison table, drill-down to faculty detail, and back navigation", async () => {
    const db = buildSeed();
    window.localStorage.setItem("awa.prototype.db.v1", JSON.stringify(db));

    await getAuthService().signIn({ username: "admin", password: "admin123" });
    const service = getService();
    await service.generatePeriodRoster("per_2570_2");
    await service.confirmPeriodRoster("per_2570_2");

    renderAdminMonitoring();

    // Default open period per_2570_1 has no roster
    expect(
      await screen.findByText("รอบการประเมินนี้ยังไม่มีรายชื่อผู้มีสิทธิ์ประเมิน (Period Roster)"),
    ).toBeInTheDocument();

    // Switch to confirmed per_2570_2
    fireEvent.click(screen.getByRole("combobox", { name: "รอบการประเมิน" }));
    fireEvent.click(await screen.findByRole("option", { name: "รอบที่ 2 ปีงบประมาณ 2570" }));

    expect(await screen.findByText("เปรียบเทียบความคืบหน้ารายคณะ")).toBeInTheDocument();
    const comparisonTable = await screen.findByRole("table");
    expect(within(comparisonTable).getByText("คณะวิทยาศาสตร์ (ข้อมูลจำลอง)")).toBeInTheDocument();
    expect(within(comparisonTable).getByText("คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)")).toBeInTheDocument();
    expect(within(comparisonTable).queryByText(/คะแนน/)).not.toBeInTheDocument();

    // Drill down into fac_sci
    const sciRow = within(comparisonTable).getByText("คณะวิทยาศาสตร์ (ข้อมูลจำลอง)").closest("tr");
    expect(sciRow).not.toBeNull();
    fireEvent.click(within(sciRow!).getByRole("button", { name: "ดูรายละเอียด" }));

    expect(await screen.findByText("ความคืบหน้ารายสาขา/ภาควิชา")).toBeInTheDocument();
    const detailTable = await screen.findByRole("table");
    expect(within(detailTable).getByText("บุคลากรตัวอย่าง 01")).toBeInTheDocument();
    expect(within(detailTable).queryByText("บุคลากรตัวอย่าง 06")).not.toBeInTheDocument();

    // Navigate back to all-faculty overview
    fireEvent.click(screen.getByRole("button", { name: "กลับไปภาพรวมทุกคณะ" }));
    expect(await screen.findByText("เปรียบเทียบความคืบหน้ารายคณะ")).toBeInTheDocument();
  });

  it("redirects Personnel + HR away from /admin-monitoring", async () => {
    await getAuthService().signIn({ username: "hr1", password: "hr123" });
    renderAdminMonitoring();

    expect(await screen.findByTestId("home-page")).toBeInTheDocument();
    expect(screen.queryByText("แดชบอร์ดติดตามผลทั้งมหาวิทยาลัย (Admin)")).not.toBeInTheDocument();
  });
});
