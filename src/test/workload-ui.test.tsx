import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/app/app-shell";
import type { WorkloadEntry } from "@/domain/types";
import { FileUploader } from "@/features/workload/file-uploader";
import { WorkloadPage } from "@/features/workload/workload-page";
import { entryTitle } from "@/features/workload/entry-helpers";
import { uploadSlots } from "@/features/workload/slots";
import { getAuthService, getService, resetPrototypeData } from "@/services";
import type { AdminAssessmentView } from "@/services";

const testRootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => {
    const { queryClient } = testRootRoute.useRouteContext();
    return (
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <Outlet />
        </AppShell>
      </QueryClientProvider>
    );
  },
});

const assessmentRoute = createRoute({
  getParentRoute: () => testRootRoute,
  path: "/my-assessment",
  component: () => <WorkloadPage periodParam="per_2570_1" onPeriodChange={() => undefined} />,
});
const testRouteTree = testRootRoute.addChildren([assessmentRoute]);

function installLocalStorage() {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, String(value)),
  };
  Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
}

async function signIn(username: "admin" | "personnel1" | "personnel2") {
  await getAuthService().signIn({
    username,
    password: username === "admin" ? "admin123" : "personnel123",
  });
}

function renderAssessment() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    routeTree: testRouteTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/my-assessment"] }),
  });
  return render(<RouterProvider router={router} />);
}

function entryName(view: AdminAssessmentView, entry: WorkloadEntry) {
  const node = view.nodes.find((item) => item.id === entry.nodeId);
  if (!node) throw new Error(`Missing node ${entry.nodeId}`);
  const siblings = view.entries.filter((item) => item.nodeId === entry.nodeId);
  return entryTitle(
    node,
    entry,
    siblings.findIndex((item) => item.id === entry.id),
  );
}

async function prepareRevisionView() {
  await signIn("admin");
  const view = await getService().getAdminAssessmentView("sub_p4");
  const decisionFor = (entryId: string) =>
    view.assessments.find((assessment) => assessment.workloadEntryId === entryId)?.status;
  const returned = view.entries.find((entry) => decisionFor(entry.id) === "revision");
  const unaffected = view.entries.find((entry) => decisionFor(entry.id) === "approved");
  if (!returned || !unaffected) throw new Error("Revision seed data missing");
  await getAuthService().signOut();
  await signIn("personnel2");
  return {
    view,
    returned,
    unaffected,
    returnedTitle: entryName(view, returned),
    unaffectedTitle: entryName(view, unaffected),
  };
}

beforeEach(async () => {
  installLocalStorage();
  class TestResizeObserver implements ResizeObserver {
    constructor(_callback: ResizeObserverCallback) {}
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  window.localStorage.clear();
  await signIn("admin");
  await resetPrototypeData();
  await getAuthService().signOut();
});

afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
  vi.unstubAllGlobals();
});

describe("Personnel workload UI", () => {
  it("allows editing only returned entries during revision and hides Add Entry", async () => {
    const { returnedTitle, unaffectedTitle } = await prepareRevisionView();
    renderAssessment();

    expect(await screen.findByRole("button", { name: "ส่งฉบับแก้ไข" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /เพิ่มรายการ/ })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: `แสดงรายละเอียด ${returnedTitle}` }));
    expect(await screen.findByRole("textbox", { name: "หมายเหตุถึงผู้ตรวจ" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `ลบ ${returnedTitle}` })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `แสดงรายละเอียด ${unaffectedTitle}` }));
    expect(screen.queryByRole("textbox", { name: "หมายเหตุถึงผู้ตรวจ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `ลบ ${unaffectedTitle}` })).not.toBeInTheDocument();
  });

  it("shows each file's evidence status and the reason when it fails", async () => {
    await signIn("personnel2");
    const view = await getService().getPersonnelWorkloadView("sub_p4");
    const entry = view.entries.find((item) => item.attachments[0]);
    const attachment = entry?.attachments[0];
    const node = entry && view.nodes.find((item) => item.id === entry.nodeId);
    if (!entry || !attachment || !node) throw new Error("Evidence seed data missing");
    const slot = uploadSlots(node).find((item) => item.id === attachment.slotId);
    if (!slot) throw new Error("Evidence slot missing");

    render(
      <FileUploader
        entryId={entry.id}
        slot={slot}
        attachments={[attachment]}
        evidenceAssessments={[
          {
            attachmentId: attachment.id,
            status: "rejected",
            reason: "ไม่พบชื่อผู้แต่งในเอกสาร",
          },
        ]}
        editable={false}
        beforeChange={async () => true}
        onAttachments={() => undefined}
        onPreview={() => undefined}
      />,
    );

    expect(screen.getByText("ไม่ผ่าน")).toBeInTheDocument();
    expect(screen.getByText("เหตุผล: ไม่พบชื่อผู้แต่งในเอกสาร")).toBeInTheDocument();
  });

  it("prevents editing and submitting after the period is closed", async () => {
    await signIn("admin");
    const view = await getService().getAdminAssessmentView("sub_p4");
    const returned = view.entries.find((entry) =>
      view.assessments.some(
        (assessment) => assessment.workloadEntryId === entry.id && assessment.status === "revision",
      ),
    );
    if (!returned) throw new Error("Revision seed data missing");
    const returnedTitle = entryName(view, returned);
    await getService().setPeriodStatus("per_2570_1", "closed");
    await getAuthService().signOut();
    await signIn("personnel2");

    renderAssessment();

    expect(await screen.findByText("รอบการประเมินนี้ปิดแล้ว")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ส่งฉบับแก้ไข" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /เพิ่มรายการ/ })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: `แสดงรายละเอียด ${returnedTitle}` }));
    expect(screen.queryByRole("textbox", { name: "หมายเหตุถึงผู้ตรวจ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `ลบ ${returnedTitle}` })).not.toBeInTheDocument();
  });
});
