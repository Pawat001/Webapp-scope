import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/app/app-shell";
import { keys } from "@/app/queries";
import {
  announcePublicationChange,
  PUBLICATION_CHANGE_STORAGE_KEY,
  subscribeToPublicationChanges,
} from "@/app/publication-events";
import { PersonnelResultsPage } from "@/features/results/personnel-results-page";
import { createMockService } from "@/services/mock/mock-service";
import { getAuthService, getService, resetPrototypeData } from "@/services";
import { memoryFileStore, browserKeyValueStore } from "@/services/mock/stores";

const periodId = "per_2569_2";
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

function createAdminTabService() {
  return createMockService({
    kv: browserKeyValueStore(),
    files: memoryFileStore(),
    getActorId: () => "u_admin",
  });
}

function mountPersonnelTab(queryClient: QueryClient) {
  const router = createRouter({
    routeTree: tree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/my-results"] }),
  });
  return render(<RouterProvider router={router} />);
}

async function startPublishedPersonnelTab() {
  await getAuthService().signIn({ username: "admin", password: "admin123" });
  await resetPrototypeData();
  await getService().publishPeriod(periodId);
  await getAuthService().signOut();
  await getAuthService().signIn({ username: "personnel1", password: "personnel123" });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = mountPersonnelTab(queryClient);
  expect(await screen.findByText("คะแนนรวมที่อนุมัติ")).toBeInTheDocument();
  return { queryClient, view };
}

beforeEach(installLocalStorage);
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await getAuthService().signOut();
});

describe("Personnel result revocation across tabs", () => {
  it("hides cached scores on unpublish, denies the next read, preserves unrelated cache, and reloads after republish", async () => {
    class TestBroadcastChannel extends EventTarget {
      private static readonly channels = new Map<string, Set<TestBroadcastChannel>>();
      constructor(private readonly name: string) {
        super();
        const peers = TestBroadcastChannel.channels.get(name) ?? new Set();
        peers.add(this);
        TestBroadcastChannel.channels.set(name, peers);
      }
      postMessage(data: unknown) {
        for (const peer of TestBroadcastChannel.channels.get(this.name) ?? []) {
          if (peer !== this) peer.dispatchEvent(new MessageEvent("message", { data }));
        }
      }
      close() {
        TestBroadcastChannel.channels.get(this.name)?.delete(this);
      }
    }
    vi.stubGlobal("BroadcastChannel", TestBroadcastChannel);

    const { queryClient, view } = await startPublishedPersonnelTab();
    queryClient.setQueryData(keys.personnelResult("per_2570_1"), {
      period: { id: "per_2570_1", name: "รอบอื่น", publishedAt: "2027-01-02T03:04:05.000Z" },
      submissionId: "other-submission",
      items: [
        {
          entryId: "other-entry",
          nodeId: "other-node",
          criterionTitle: "อื่น",
          score: 42,
          maxScore: null,
        },
      ],
      totalScore: 42,
      totalMaxScore: null,
    });

    const adminTabService = createAdminTabService();
    await adminTabService.unpublishPeriod(periodId, "แก้ไขผล");
    announcePublicationChange(periodId);
    expect(await screen.findByText("ยังไม่เผยแพร่ผลการประเมิน")).toBeInTheDocument();
    expect(screen.queryByText("คะแนนรวมที่อนุมัติ")).not.toBeInTheDocument();
    expect(queryClient.getQueryData(keys.personnelResult(periodId))).toBeNull();
    expect(queryClient.getQueryData(keys.personnelResult("per_2570_1"))).toMatchObject({
      totalScore: 42,
    });
    await expect(getService().getMyPublishedResult(periodId)).rejects.toMatchObject({
      code: "CONFLICT",
    });

    view.unmount();
    mountPersonnelTab(queryClient);
    expect(await screen.findByText("ยังไม่เผยแพร่ผลการประเมิน")).toBeInTheDocument();
    expect(screen.queryByText("คะแนนรวมที่อนุมัติ")).not.toBeInTheDocument();

    await adminTabService.publishPeriod(periodId);
    announcePublicationChange(periodId);
    await waitFor(() => expect(screen.getByText("คะแนนรวมที่อนุมัติ")).toBeInTheDocument());
  });

  it("uses the storage-event fallback when BroadcastChannel is unavailable", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const received: string[] = [];
    const unsubscribe = subscribeToPublicationChanges((changedPeriodId) => {
      received.push(changedPeriodId);
    });

    announcePublicationChange(periodId);
    const newValue = window.localStorage.getItem(PUBLICATION_CHANGE_STORAGE_KEY);
    expect(newValue).not.toBeNull();
    window.dispatchEvent(
      new StorageEvent("storage", { key: PUBLICATION_CHANGE_STORAGE_KEY, newValue }),
    );
    expect(received).toEqual([periodId]);
    announcePublicationChange(periodId);
    const repeatedValue = window.localStorage.getItem(PUBLICATION_CHANGE_STORAGE_KEY);
    expect(repeatedValue).not.toBe(newValue);
    window.dispatchEvent(
      new StorageEvent("storage", { key: PUBLICATION_CHANGE_STORAGE_KEY, newValue: repeatedValue }),
    );
    expect(received).toEqual([periodId, periodId]);
    unsubscribe();
  });

  it("rechecks publication when the window gains focus and when the page becomes visible", async () => {
    const { queryClient } = await startPublishedPersonnelTab();
    const adminTabService = createAdminTabService();
    await adminTabService.unpublishPeriod(periodId, "แก้ไขผล");
    window.dispatchEvent(new Event("focus"));
    expect(await screen.findByText("ยังไม่เผยแพร่ผลการประเมิน")).toBeInTheDocument();
    expect(queryClient.getQueryData(keys.personnelResult(periodId))).toBeNull();

    await adminTabService.publishPeriod(periodId);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(screen.getByText("คะแนนรวมที่อนุมัติ")).toBeInTheDocument());

    await adminTabService.unpublishPeriod(periodId, "แก้ไขผลอีกครั้ง");
    const visibilityDescriptor = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await screen.findByText("ยังไม่เผยแพร่ผลการประเมิน")).toBeInTheDocument();
    if (visibilityDescriptor) {
      Object.defineProperty(document, "visibilityState", visibilityDescriptor);
    } else {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });
});
