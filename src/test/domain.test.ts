import { describe, expect, it } from "vitest";
import {
  createField,
  createNode,
  emptyScoreInput,
  emptyScoring,
  pendingReview,
} from "@/domain/factories";
import {
  computeEntryScore,
  computeTotals,
  grandTotal,
  validateApprovedScore,
} from "@/domain/scoring";
import {
  duplicateSubtree,
  flattenTree,
  insertNode,
  moveNode,
  moveSibling,
  removeSubtree,
  setSubtreeStatus,
} from "@/domain/tree";
import type { AssessmentNode, WorkEntry } from "@/domain/types";
import {
  validateEntry,
  validateFieldInput,
  validateFieldValue,
  validateFile,
} from "@/domain/validation";
import {
  allowedReviewActions,
  applyReviewAction,
  canCorrectEntry,
  canCreateEntryInSubmission,
  isPeriodOpenForPersonnelWrites,
  statusAfterSubmit,
} from "@/domain/workflow";

let seq = 0;
const add = (nodes: AssessmentNode[], id: string, parentId: string | null) =>
  insertNode(nodes, { ...createNode("v", parentId, id), id }, parentId);
const tree = () => {
  let n: AssessmentNode[] = [];
  for (const [id, parent] of [
    ["a", null],
    ["a1", "a"],
    ["a1x", "a1"],
    ["a1y", "a1"],
    ["a2", "a"],
    ["b", null],
  ] as const) {
    n = add(n, id, parent);
  }
  return n;
};
const numbers = (nodes: AssessmentNode[]) =>
  Object.fromEntries(flattenTree(nodes).map((f) => [f.node.id, f.number]));
const entry = (nodeId: string, extra: Partial<WorkEntry> = {}): WorkEntry => ({
  id: `e${++seq}`,
  submissionId: "s",
  nodeId,
  values: {},
  scoreInput: emptyScoreInput(),
  proposedScore: 0,
  note: "",
  attachments: [],
  review: pendingReview(),
  createdAt: "",
  updatedAt: "",
  ...extra,
});

describe("criteria hierarchy", () => {
  it("numbers criteria from their position at any depth", () => {
    expect(numbers(tree())).toEqual({
      a: "1",
      a1: "1.1",
      a1x: "1.1.1",
      a1y: "1.1.2",
      a2: "1.2",
      b: "2",
    });
  });
  it("renumbers after reordering and moving to another parent", () => {
    expect(numbers(moveSibling(tree(), "b", -1))).toMatchObject({ b: "1", a: "2", a1x: "2.1.1" });
    expect(numbers(moveNode(tree(), "a1", "b", 0))).toMatchObject({
      a1: "2.1",
      a1x: "2.1.1",
      a2: "1.1",
    });
  });
  it("refuses to move a criterion inside its own descendant", () => {
    expect(() => moveNode(tree(), "a", "a1x", 0)).toThrow();
  });
  it("duplicates a whole branch with new ids right after the original", () => {
    const { nodes, createdId } = duplicateSubtree(tree(), "a1", () => `copy${++seq}`);
    expect(nodes).toHaveLength(9);
    expect(numbers(nodes)[createdId]).toBe("1.2");
    expect(nodes.filter((n) => n.parentId === createdId)).toHaveLength(2);
  });
  it("removes a branch and skips archived criteria in numbering", () => {
    expect(removeSubtree(tree(), "a1").map((n) => n.id)).toEqual(["a", "a2", "b"]);
    const archived = setSubtreeStatus(tree(), "a1", "archived");
    expect(numbers(archived)).toEqual({ a: "1", a2: "1.1", b: "2" });
    expect(flattenTree(archived, { includeArchived: true })).toHaveLength(6);
  });
});

describe("scoring", () => {
  const base = emptyScoring();
  it("scores main and co-contributors from configuration", () => {
    const s = { ...base, mode: "contributor" as const, mainScore: 10, coScore: 5 };
    expect(
      computeEntryScore(s, {
        values: {},
        scoreInput: { ...emptyScoreInput(), contributorRole: "main" },
      }),
    ).toBe(10);
    expect(
      computeEntryScore(s, {
        values: {},
        scoreInput: { ...emptyScoreInput(), contributorRole: "co" },
      }),
    ).toBe(5);
  });
  it("keeps a manual score inside its minimum and maximum", () => {
    const s = { ...base, mode: "manual" as const, min: 0, max: 5 };
    expect(
      computeEntryScore(s, { values: {}, scoreInput: { ...emptyScoreInput(), manual: 9 } }),
    ).toBe(5);
  });
  it("multiplies an option score by a quantity field", () => {
    const s = {
      ...base,
      mode: "options" as const,
      multiplierFieldId: "credit",
      options: [{ id: "o", label: "", score: 2, description: "" }],
    };
    expect(
      computeEntryScore(s, {
        values: { credit: 3 },
        scoreInput: { ...emptyScoreInput(), optionId: "o" },
      }),
    ).toBe(6);
  });
  it("picks the score of the matching range", () => {
    const s = {
      ...base,
      mode: "range" as const,
      sourceFieldId: "h",
      ranges: [
        { id: "r1", from: 6, to: 11, score: 1, label: "" },
        { id: "r2", from: 12, to: 29, score: 2, label: "" },
      ],
    };
    expect(computeEntryScore(s, { values: { h: 12 }, scoreInput: emptyScoreInput() })).toBe(2);
    expect(computeEntryScore(s, { values: { h: 2 }, scoreInput: emptyScoreInput() })).toBe(0);
  });
  it("rolls totals up the hierarchy and applies caps", () => {
    const nodes = tree().map((n) =>
      n.id === "a" ? { ...n, scoring: { ...n.scoring, cap: 10 } } : n,
    );
    const entries = [
      entry("a1x", { proposedScore: 8 }),
      entry("a2", { proposedScore: 7 }),
      entry("b", { proposedScore: 3 }),
    ];
    const totals = computeTotals(nodes, entries, "proposed");
    expect(totals.get("a1")).toBe(8);
    expect(totals.get("a")).toBe(10);
    expect(grandTotal(nodes, totals)).toBe(13);
  });
  it("counts only approved entries, at the Admin score, without changing the proposed score", () => {
    const e1 = entry("b", {
      proposedScore: 4,
      review: { ...pendingReview(), decision: "approved", approvedScore: 2 },
    });
    const e2 = entry("b", {
      proposedScore: 5,
      review: { ...pendingReview(), decision: "rejected" },
    });
    const nodes = tree();
    expect(grandTotal(nodes, computeTotals(nodes, [e1, e2], "approved"))).toBe(2);
    expect(grandTotal(nodes, computeTotals(nodes, [e1, e2], "proposed"))).toBe(9);
  });
});

describe("validation", () => {
  const field = {
    id: "f",
    type: "number" as const,
    label: "",
    description: "",
    placeholder: "",
    helpText: "",
    required: true,
    visible: true,
    defaultValue: "",
    options: [],
    min: 1,
    max: 6,
    maxLength: null,
  };
  it("flags required, out-of-range and bad link values", () => {
    expect(validateFieldValue(field, null)).not.toBeNull();
    expect(validateFieldValue(field, 7)).not.toBeNull();
    expect(validateFieldValue(field, 3)).toBeNull();
    expect(validateFieldValue({ ...field, type: "url" }, "example")).not.toBeNull();
  });
  it("rejects mismatched field types and invalid select/multiselect options", () => {
    expect(validateFieldValue(field, "3" as unknown as number)).not.toBeNull();
    expect(
      validateFieldValue({ ...field, required: false }, "" as unknown as number),
    ).not.toBeNull();
    expect(validateFieldValue(field, Number.NaN)).not.toBeNull();
    expect(
      validateFieldInput({ ...field, type: "text", required: false }, 123 as unknown as string),
    ).not.toBeNull();
    expect(validateFieldValue({ ...field, type: "text", required: false }, false)).not.toBeNull();

    const selectField = {
      ...field,
      type: "select" as const,
      min: null,
      max: null,
      options: [
        { id: "opt_1", label: "ตัวเลือก 1" },
        { id: "opt_2", label: "ตัวเลือก 2" },
      ],
    };
    expect(validateFieldValue(selectField, "opt_1")).toBeNull();
    expect(validateFieldValue(selectField, "opt_missing")).not.toBeNull();
    expect(
      validateFieldValue({ ...selectField, type: "multiselect" }, ["opt_1", "bad"]),
    ).not.toBeNull();
    expect(validateFieldValue({ ...selectField, type: "multiselect" }, "opt_1")).not.toBeNull();
    expect(
      validateFieldValue(
        { ...field, type: "checkbox", min: null, max: null },
        "true" as unknown as boolean,
      ),
    ).not.toBeNull();
    expect(
      validateFieldValue({ ...field, type: "date", min: null, max: null }, "2026-02-30"),
    ).not.toBeNull();
    expect(
      validateFieldValue(
        { ...field, type: "daterange", min: null, max: null },
        {
          from: "2026-11-10",
          to: "2026-11-01",
        },
      ),
    ).not.toBeNull();
  });
  it("rejects files of the wrong type or over the size limit", () => {
    const rule = { accept: ["pdf" as const], maxSizeMb: 1 };
    expect(validateFile({ name: "a.pdf", size: 1000 }, rule)).toBeNull();
    expect(validateFile({ name: "a.exe", size: 1000 }, rule)).not.toBeNull();
    expect(validateFile({ name: "a.pdf", size: 2 * 1024 * 1024 }, rule)).not.toBeNull();
  });
  it("requires configured evidence and a score choice", () => {
    const node: AssessmentNode = {
      ...createNode("v", null, "n"),
      fields: [field],
      evidence: [
        {
          id: "ev",
          label: "",
          description: "",
          required: true,
          multiple: true,
          accept: ["pdf"],
          maxSizeMb: 5,
        },
      ],
      scoring: { ...emptyScoring(), mode: "contributor" },
    };
    const issues = validateEntry(node, entry(node.id));
    expect(issues.count).toBe(3);
    expect(issues.evidence["ev"]).toBeDefined();
  });
});

describe("review workflow", () => {
  it("follows the allowed status changes", () => {
    expect(statusAfterSubmit("draft")).toBe("submitted");
    expect(statusAfterSubmit("revision_required")).toBe("resubmitted");
    expect(() => statusAfterSubmit("approved")).toThrow();
    expect(applyReviewAction("submitted", "start")).toBe("under_review");
    expect(applyReviewAction("under_review", "request_revision")).toBe("revision_required");
    expect(() => applyReviewAction("draft", "approve")).toThrow();
    expect(allowedReviewActions("approved")).toEqual([]);
  });

  it("enforces period-open, draft creation, and returned-entry correction helpers", () => {
    expect(isPeriodOpenForPersonnelWrites("open")).toBe(true);
    expect(isPeriodOpenForPersonnelWrites("closed")).toBe(false);
    expect(isPeriodOpenForPersonnelWrites("upcoming")).toBe(false);

    expect(canCreateEntryInSubmission("draft")).toBe(true);
    expect(canCreateEntryInSubmission("revision_required")).toBe(false);
    expect(canCreateEntryInSubmission("submitted")).toBe(false);

    expect(canCorrectEntry("draft", "pending")).toBe(true);
    expect(canCorrectEntry("revision_required", "revision")).toBe(true);
    expect(canCorrectEntry("revision_required", "approved")).toBe(false);
    expect(canCorrectEntry("revision_required", "rejected")).toBe(false);
    expect(canCorrectEntry("revision_required", "pending")).toBe(false);
    expect(canCorrectEntry("submitted", "revision")).toBe(false);
  });

  it("validates admin approved scores against scoring modes, bounds, and caps", () => {
    const manualNode: AssessmentNode = {
      ...createNode("v", null, "manual"),
      scoring: { ...emptyScoring(), mode: "manual", min: 1, max: 5, cap: 4 },
    };
    expect(validateApprovedScore(manualNode, null, "approved")).toBeNull();
    expect(validateApprovedScore(manualNode, 3, "approved")).toBeNull();
    expect(validateApprovedScore(manualNode, -1, "approved")).not.toBeNull();
    expect(validateApprovedScore(manualNode, Number.NaN, "approved")).not.toBeNull();
    expect(validateApprovedScore(manualNode, 0, "approved")).not.toBeNull();
    expect(validateApprovedScore(manualNode, 4.5, "approved")).not.toBeNull();
    expect(validateApprovedScore(manualNode, 2, "rejected")).not.toBeNull();

    const noneNode = createNode("v", null, "none");
    expect(validateApprovedScore(noneNode, 0, "approved")).toBeNull();
    expect(validateApprovedScore(noneNode, 1, "approved")).not.toBeNull();

    const multipliedNode: AssessmentNode = {
      ...createNode("v", null, "multiplied"),
      fields: [{ ...createField("number", "หน่วยกิต"), id: "credit", min: 0.5, max: 4 }],
      scoring: {
        ...emptyScoring(),
        mode: "options",
        multiplierFieldId: "credit",
        options: [{ id: "o1", label: "หลัก", score: 2, description: "" }],
      },
    };
    expect(validateApprovedScore(multipliedNode, 8, "approved")).toBeNull();
    expect(validateApprovedScore(multipliedNode, 9, "approved")).not.toBeNull();
  });
});
