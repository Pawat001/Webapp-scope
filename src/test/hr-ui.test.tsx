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
import { HrAssignmentsPage } from "@/features/hr/hr-assignments-page";
import { HrLandingPage } from "@/features/hr/hr-landing-page";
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

const homeRoute = createRoute({
  getParentRoute: () => root,
  path: "/",
  component: () => <div data-testid="home-page">หน้าหลัก</div>,
});

const hrAssignmentsRoute = createRoute({
  getParentRoute: () => root,
  path: "/hr-assignments",
  component: () => (
    <RoleGate roles={["admin"]}>
      <HrAssignmentsPage />
    </RoleGate>
  ),
});

const hrRoute = createRoute({
  getParentRoute: () => root,
  path: "/hr",
  component: () => (
    <RoleGate requireHr>
      <HrLandingPage />
    </RoleGate>
  ),
});

const myAssessmentRoute = createRoute({
  getParentRoute: () => root,
  path: "/my-assessment",
  component: () => (
    <RoleGate roles={["personnel"]}>
      <div data-testid="personnel-assessment-page">แบบประเมินของฉัน</div>
    </RoleGate>
  ),
});

const tree = root.addChildren([homeRoute, hrAssignmentsRoute, hrRoute, myAssessmentRoute]);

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

function renderAt(path: "/hr-assignments" | "/hr" | "/my-assessment") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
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

describe("HR assignment and scope UI", () => {
  it("lets Admin assign and revoke HR faculty scope", async () => {
    await getAuthService().signIn({ username: "admin", password: "admin123" });
    renderAt("/hr-assignments");

    expect(await screen.findByText("จัดการสิทธิ์ HR ประจำคณะ")).toBeInTheDocument();

    const searchInput = await screen.findByLabelText("ค้นหาผู้ใช้");
    fireEvent.change(searchInput, { target: { value: "ปิยะ" } });

    const userButton = await screen.findByRole("button", { name: /อ\.ดร\.ปิยะ ธนากร/ });
    fireEvent.click(userButton);

    const facultyTrigger = screen.getByRole("combobox", { name: "คณะที่มอบหมาย" });
    fireEvent.click(facultyTrigger);
    const engOption = await screen.findByRole("option", { name: /ENG — คณะวิศวกรรมศาสตร์/ });
    fireEvent.click(engOption);

    fireEvent.click(screen.getByRole("button", { name: "มอบสิทธิ์ HR" }));

    await waitFor(() => {
      expect(screen.getByText(/ENG · คณะวิศวกรรมศาสตร์/)).toBeInTheDocument();
    });

    const assignedBadge = screen.getByText(/ENG · คณะวิศวกรรมศาสตร์/);
    const row = assignedBadge.closest("li");
    expect(row).not.toBeNull();
    fireEvent.click(within(row!).getByRole("button", { name: "ยกเลิกสิทธิ์" }));

    const confirmBtn = await screen.findByRole("button", { name: "ยืนยันการยกเลิกสิทธิ์" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByText(/ENG · คณะวิศวกรรมศาสตร์/)).not.toBeInTheDocument();
    });
  });

  it("displays only assigned faculties on the HR landing page", async () => {
    await getAuthService().signIn({ username: "hr1", password: "hr123" });
    renderAt("/hr");

    expect(await screen.findByText("ขอบเขตการกำกับดูแล HR ประจำคณะ")).toBeInTheDocument();
    expect(screen.getByText("คณะวิทยาศาสตร์ (ข้อมูลจำลอง)")).toBeInTheDocument();
    expect(screen.queryByText("คณะวิศวกรรมศาสตร์ (ข้อมูลจำลอง)")).not.toBeInTheDocument();
  });

  it("redirects Personnel without HR assignment away from HR routes", async () => {
    await getAuthService().signIn({ username: "personnel1", password: "personnel123" });
    renderAt("/hr");

    expect(await screen.findByTestId("home-page")).toBeInTheDocument();
    expect(screen.queryByText("ขอบเขตการกำกับดูแล HR ประจำคณะ")).not.toBeInTheDocument();
  });

  it("lets Personnel + HR retain Personnel self-assessment access alongside HR nav", async () => {
    await getAuthService().signIn({ username: "hr1", password: "hr123" });
    renderAt("/my-assessment");

    expect(await screen.findByTestId("personnel-assessment-page")).toBeInTheDocument();
    expect((await screen.findAllByRole("link", { name: "ขอบเขต HR" })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "แบบประเมินของฉัน" }).length).toBeGreaterThan(0);
  });
});
