import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/app/app-shell";
import { PersonnelResultsPage } from "@/features/results/personnel-results-page";
import { getAuthService, getService } from "@/services";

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
const route = createRoute({
  getParentRoute: () => root,
  path: "/my-results",
  component: PersonnelResultsPage,
});
const tree = root.addChildren([route]);

function installLocalStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() {
        return values.size;
      },
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => void values.delete(key),
      setItem: (key: string, value: string) => void values.set(key, value),
    },
  });
}

async function setup() {
  await getAuthService().signIn({ username: "personnel1", password: "personnel123" });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: tree,
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: ["/my-results"] }),
  });
  render(<RouterProvider router={router} />);
}

beforeEach(installLocalStorage);
afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
});

describe("Personnel published results UI", () => {
  it("shows an unpublished message without score data", async () => {
    await setup();
    expect(await screen.findByText("ยังไม่เผยแพร่ผลการประเมิน")).toBeInTheDocument();
    expect(screen.queryByText("คะแนนรวมที่อนุมัติ")).not.toBeInTheDocument();
  });

  it("shows approved item and total scores after publication", async () => {
    await getAuthService().signIn({ username: "admin", password: "admin123" });
    await getService().publishPeriod("per_2569_2");
    await getAuthService().signOut();
    await setup();
    expect(await screen.findByText("คะแนนรวมที่อนุมัติ")).toBeInTheDocument();
    expect(screen.getByText("21 / —")).toBeInTheDocument();
    expect(
      screen.getByText("ไม่สามารถระบุคะแนนเต็มได้ เนื่องจากบางเกณฑ์ไม่มีเพดานคะแนนรวมที่กำหนดไว้"),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "คะแนนรายรายการ" })).toBeInTheDocument();
    expect(screen.getByText("6 / 12")).toBeInTheDocument();
    expect(screen.getByText("15 / 15")).toBeInTheDocument();
    expect(screen.queryByText(/คะแนนตั้งต้น|ความเห็น|หลักฐาน/)).not.toBeInTheDocument();
  });
});
