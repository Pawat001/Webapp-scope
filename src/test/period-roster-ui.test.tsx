import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/app/app-shell";
import { RoleGate } from "@/components/common/page";
import { PeriodsPage } from "@/features/periods/periods-page";
import { WorkloadPage } from "@/features/workload/workload-page";
import { getAuthService } from "@/services";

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

const periodsRoute = createRoute({
  getParentRoute: () => root,
  path: "/periods",
  component: () => (
    <RoleGate roles={["admin"]}>
      <PeriodsPage />
    </RoleGate>
  ),
});

const myAssessmentRoute = createRoute({
  getParentRoute: () => root,
  path: "/my-assessment",
  component: () => (
    <RoleGate roles={["personnel"]}>
      <WorkloadPage periodParam={undefined} onPeriodChange={() => {}} />
    </RoleGate>
  ),
});

const tree = root.addChildren([periodsRoute, myAssessmentRoute]);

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

function renderAt(path: "/periods" | "/my-assessment") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

beforeEach(() => installStorage());

afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
});

describe("Period Roster UI", () => {
  it("lets Admin generate, adjust with reason, and confirm a period roster in PeriodsPage", async () => {
    await getAuthService().signIn({ username: "admin", password: "admin123" });
    renderAt("/periods");

    const actionButton = await screen.findByRole("button", {
      name: "การทำงานกับ รอบที่ 2 ปีงบประมาณ 2570",
    });
    fireEvent.keyDown(actionButton, { key: "Enter" });

    const rosterMenuItem = await screen.findByRole("menuitem", { name: "รายชื่อผู้มีสิทธิ์" });
    fireEvent.click(rosterMenuItem);

    expect(await screen.findByText("ยังไม่ได้สร้างรายชื่อผู้มีสิทธิ์ประเมิน")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "สร้างรายชื่อผู้มีสิทธิ์" }));

    expect(await screen.findByText("ผู้มีสิทธิ์ 5 / 5 คน")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("บุคลากรตัวอย่าง 06")).not.toBeInTheDocument();

    const p3Row = within(dialog).getByText("บุคลากรตัวอย่าง 03").closest("li");
    expect(p3Row).not.toBeNull();
    fireEvent.click(within(p3Row!).getByRole("button", { name: "คัดออก" }));

    const reasonInput = await screen.findByLabelText("เหตุผลการปรับรายชื่อ");
    fireEvent.change(reasonInput, { target: { value: "ลาศึกษาต่อ" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกการปรับรายชื่อ" }));

    expect(await screen.findByText("ผู้มีสิทธิ์ 4 / 5 คน")).toBeInTheDocument();
    expect(screen.getByText("เหตุผล: ลาศึกษาต่อ")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ยืนยันรายชื่อ" }));
    await waitFor(() => {
      expect(screen.getByText("ยืนยันแล้ว (ล็อกรายชื่อ)")).toBeInTheDocument();
    });
  });

  it("shows an ineligible state for support personnel on academic-only periods", async () => {
    const dbSeedModule = await import("@/services/mock/seed");
    const db = dbSeedModule.buildSeed();
    window.localStorage.setItem("awa.prototype.db.v1", JSON.stringify(db));

    // Sign in as u_p6 via session store
    window.localStorage.setItem(
      "awa.auth.session.v1",
      JSON.stringify({
        userId: "u_p6",
        role: "personnel",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      }),
    );

    renderAt("/my-assessment");

    expect(await screen.findByText("ท่านไม่อยู่ในกลุ่มผู้มีสิทธิ์ประเมินของรอบนี้")).toBeInTheDocument();
  });
});
