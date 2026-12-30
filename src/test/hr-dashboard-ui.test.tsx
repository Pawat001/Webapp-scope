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
import { HrDashboardPage } from "@/features/hr/hr-dashboard-page";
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

const hrRoute = createRoute({
  getParentRoute: () => root,
  path: "/hr",
  component: () => (
    <RoleGate requireHr>
      <HrDashboardPage />
    </RoleGate>
  ),
});

const tree = root.addChildren([hrRoute]);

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

function renderHrDashboard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/hr"] }),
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

describe("HR Faculty Dashboard UI", () => {
  it("shows missing roster notice on legacy period, draft notice, and confirmed progress table with faculty switching", async () => {
    // Seed a confirmed roster on per_2570_2, a draft roster on a new period, and assign fac_eng to u_p2
    const db = buildSeed();
    window.localStorage.setItem("awa.prototype.db.v1", JSON.stringify(db));

    await getAuthService().signIn({ username: "admin", password: "admin123" });
    const service = getService();
    await service.assignHrFaculty({ userId: "u_p2", facultyId: "fac_eng" });
    await service.generatePeriodRoster("per_2570_2");
    await service.confirmPeriodRoster("per_2570_2");
    const draftPeriod = await service.createPeriod({
      name: "รอบฉบับร่าง",
      startDate: "2027-10-01",
      endDate: "2028-03-31",
      versionId: "ver_2570",
    });
    await service.generatePeriodRoster(draftPeriod.id);
    await getAuthService().signOut();

    await getAuthService().signIn({ username: "hr1", password: "hr123" });
    renderHrDashboard();

    // Default open period is per_2570_1 (legacy missing roster)
    expect(
      await screen.findByText("รอบการประเมินนี้ยังไม่มีรายชื่อผู้มีสิทธิ์ประเมิน (Period Roster)"),
    ).toBeInTheDocument();

    // Switch to draftPeriod -> shows draft roster notice
    const periodTrigger = screen.getByRole("combobox", { name: "รอบการประเมิน" });
    fireEvent.click(periodTrigger);
    fireEvent.click(await screen.findByRole("option", { name: "รอบฉบับร่าง" }));

    expect(await screen.findByText("รายชื่อผู้มีสิทธิ์ประเมินยังเป็นฉบับร่าง")).toBeInTheDocument();

    // Switch to confirmed per_2570_2 -> shows counts, branch breakdown, and personnel table
    fireEvent.click(screen.getByRole("combobox", { name: "รอบการประเมิน" }));
    fireEvent.click(await screen.findByRole("option", { name: "รอบที่ 2 ปีงบประมาณ 2570" }));

    expect(await screen.findByText("ผู้มีสิทธิ์ประเมิน")).toBeInTheDocument();
    const table = await screen.findByRole("table");
    expect(within(table).getByText("บุคลากรตัวอย่าง 01")).toBeInTheDocument();
    expect(within(table).queryByText("บุคลากรตัวอย่าง 06")).not.toBeInTheDocument();
    expect(within(table).queryByText(/คะแนน/)).not.toBeInTheDocument();

    // Switch faculty to fac_eng -> shows 0 eligible in fac_eng
    fireEvent.click(screen.getByRole("combobox", { name: "คณะ" }));
    fireEvent.click(await screen.findByRole("option", { name: /ENG — คณะวิศวกรรมศาสตร์/ }));

    expect(await screen.findByText("ไม่พบรายชื่อบุคลากรตามตัวกรองที่เลือก")).toBeInTheDocument();
  });
});
