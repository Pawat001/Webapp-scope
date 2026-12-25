import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { EvidenceReviewPanel } from "@/features/review/evidence-review-panel";
import { getAuthService, getService, resetPrototypeData } from "@/services";

function panel(
  submissionId: string,
  entryId: string,
  attachment: NonNullable<
    Awaited<
      ReturnType<ReturnType<typeof getService>["getAdminAssessmentView"]>
    >["entries"][number]["attachments"][number]
  >,
  history: Awaited<
    ReturnType<ReturnType<typeof getService>["getAdminAssessmentView"]>
  >["evidenceAssessments"],
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EvidenceReviewPanel
        submissionId={submissionId}
        entryId={entryId}
        attachments={[attachment]}
        history={history}
        onPreview={() => undefined}
        onSaved={() => undefined}
      />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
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
  await getAuthService().signIn({ username: "admin", password: "admin123" });
  await resetPrototypeData();
});

describe("Admin evidence review UI", () => {
  it("shows evidence status and history and verifies without changing entry decisions", async () => {
    const view = await getService().getAdminAssessmentView("sub_p2");
    const originalSubmission = view.submission.status;
    const originalAssessments = view.assessments;
    const entry = view.entries.find((item) => item.attachments.length > 0);
    const attachment = entry?.attachments[0];
    if (!entry || !attachment) throw new Error("seed evidence missing");
    panel("sub_p2", entry.id, attachment, view.evidenceAssessments);
    expect(screen.getByText(attachment.name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ตรวจสอบแล้ว" }));
    await waitFor(async () =>
      expect(
        (await getService().getAdminAssessmentView("sub_p2")).evidenceAssessments,
      ).toHaveLength(1),
    );
    const after = await getService().getAdminAssessmentView("sub_p2");
    expect(after.assessments).toEqual(originalAssessments);
    expect(after.submission.status).toBe(originalSubmission);
  });

  it("requires a rejection reason and records a reason when rejected", async () => {
    const view = await getService().getAdminAssessmentView("sub_p2");
    const entry = view.entries.find((item) => item.attachments.length > 0);
    const attachment = entry?.attachments[0];
    if (!entry || !attachment) throw new Error("seed evidence missing");
    panel("sub_p2", entry.id, attachment, view.evidenceAssessments);
    fireEvent.click(screen.getByRole("button", { name: "ไม่ผ่าน" }));
    fireEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
    expect(await screen.findByText("กรุณาระบุเหตุผลที่หลักฐานไม่ผ่าน")).toBeInTheDocument();
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), {
      target: { value: "ไฟล์อ่านไม่ได้" },
    });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
    await waitFor(async () =>
      expect(
        (await getService().getAdminAssessmentView("sub_p2")).evidenceAssessments[0]?.reason,
      ).toBe("ไฟล์อ่านไม่ได้"),
    );
  });
});
