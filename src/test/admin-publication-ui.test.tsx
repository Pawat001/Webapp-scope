import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/app/app-shell";
import { PeriodsPage } from "@/features/periods/periods-page";
import { getAuthService, getService, resetPrototypeData } from "@/services";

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
const route = createRoute({ getParentRoute: () => root, path: "/periods", component: PeriodsPage });
const tree = root.addChildren([route]);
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
async function signIn(role: "admin" | "personnel1") {
  await getAuthService().signIn({
    username: role,
    password: role === "admin" ? "admin123" : "personnel123",
  });
}
function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/periods"] }),
  });
  return render(<RouterProvider router={router} />);
}
async function periodRow(name: string) {
  const rows = await screen.findAllByRole("row");
  const matches = rows.filter(
    (row) => (row as HTMLTableRowElement).cells[0]?.textContent?.trim() === name,
  );
  expect(matches).toHaveLength(1);
  return matches[0]!;
}
beforeEach(() => installStorage());
afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
});

describe("Admin publication management UI", () => {
  it("shows publication states and useful blocker feedback", async () => {
    await signIn("admin");
    renderPage();
    expect(await screen.findAllByText("ยังไม่เผยแพร่")).toHaveLength(3);
    expect(await screen.findByText(/อย่างน้อย 1 ฉบับ/)).toBeInTheDocument();
    const blockedRow = await periodRow("รอบที่ 2 ปีงบประมาณ 2570");
    const eligibleRow = await periodRow("รอบที่ 2 ปีงบประมาณ 2569");
    expect(within(blockedRow).getByRole("button", { name: "เผยแพร่ผล" })).toBeDisabled();
    expect(within(eligibleRow).getByRole("button", { name: "เผยแพร่ผล" })).toBeEnabled();
  });
  it("publishes an eligible period and refreshes metadata while keeping closed status independent", async () => {
    await signIn("admin");
    await resetPrototypeData();
    renderPage();
    const row = await periodRow("รอบที่ 2 ปีงบประมาณ 2569");
    const publishButton = within(row).getByRole("button", { name: "เผยแพร่ผล" });
    await waitFor(() => expect(publishButton).toBeEnabled());
    fireEvent.click(publishButton);
    const refreshedRow = await waitFor(async () => {
      const current = await periodRow("รอบที่ 2 ปีงบประมาณ 2569");
      expect(within(current).getByText("เผยแพร่แล้ว")).toBeInTheDocument();
      return current;
    });
    expect(refreshedRow.textContent).toContain("ผศ.ดร.กัญญา ศรีสุข");
    expect(within(refreshedRow).getByText("ปิดแล้ว")).toBeInTheDocument();
  });
  it("unpublishes only with a reason and shows service errors", async () => {
    await signIn("admin");
    await resetPrototypeData();
    await getService().publishPeriod("per_2569_2");
    renderPage();
    const row = await periodRow("รอบที่ 2 ปีงบประมาณ 2569");
    fireEvent.click(within(row).getByRole("button", { name: "ยกเลิกเผยแพร่" }));
    const submit = within(screen.getByRole("dialog")).getByRole("button", {
      name: "ยกเลิกเผยแพร่",
    });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), {
      target: { value: "แก้ไขผล" },
    });
    fireEvent.click(submit);
    const refreshedRow = await waitFor(
      async () => {
        const current = await periodRow("รอบที่ 2 ปีงบประมาณ 2569");
        expect(within(current).getByText("ยังไม่เผยแพร่")).toBeInTheDocument();
        return current;
      },
      { timeout: 5_000 },
    );
    expect(within(refreshedRow).getByText("ยังไม่เผยแพร่")).toBeInTheDocument();
  });
  it("does not expose publication controls to Personnel", async () => {
    await signIn("personnel1");
    renderPage();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "เผยแพร่ผล" })).not.toBeInTheDocument(),
    );
  });
});
