/** Scoring rules. All scores come from configuration; nothing here is specific to a criterion. */
import type { AssessmentNode, EntryDecision, Id, ScoringConfig, WorkEntry } from "./types";

type ScoreSource = Pick<WorkEntry, "values" | "scoreInput">;

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function numberValue(entry: ScoreSource, fieldId: Id | null): number | null {
  if (!fieldId) return null;
  const raw = entry.values[fieldId];
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw)))
    return Number(raw);
  return null;
}

/** Base score for one entry before the criterion cap is applied. */
export function computeEntryScore(scoring: ScoringConfig, entry: ScoreSource): number {
  let base = 0;
  switch (scoring.mode) {
    case "none":
      return 0;
    case "manual": {
      const manual = entry.scoreInput.manual;
      if (manual === null || !Number.isFinite(manual)) return 0;
      base = Math.min(scoring.max, Math.max(scoring.min, manual));
      break;
    }
    case "options":
      base = scoring.options.find((o) => o.id === entry.scoreInput.optionId)?.score ?? 0;
      break;
    case "contributor":
      base =
        entry.scoreInput.contributorRole === "main"
          ? scoring.mainScore
          : entry.scoreInput.contributorRole === "co"
            ? scoring.coScore
            : 0;
      break;
    case "range": {
      const value = numberValue(entry, scoring.sourceFieldId);
      if (value === null) return 0;
      base = scoring.ranges.find((r) => value >= r.from && value <= r.to)?.score ?? 0;
      break;
    }
  }
  if (scoring.multiplierFieldId) {
    const factor = numberValue(entry, scoring.multiplierFieldId);
    base = factor === null ? 0 : base * Math.max(0, factor);
  }
  return round(base);
}

export type ScoreBasis = "proposed" | "approved";

export function entryScore(entry: WorkEntry, basis: ScoreBasis): number {
  if (basis === "proposed") return entry.proposedScore;
  if (entry.review.decision !== "approved") return 0;
  return entry.review.approvedScore ?? entry.proposedScore;
}

/** Totals per criterion, rolled up through the hierarchy with each criterion's cap applied. */
export function computeTotals(
  nodes: AssessmentNode[],
  entries: WorkEntry[],
  basis: ScoreBasis,
): Map<Id, number> {
  const own = new Map<Id, number>();
  for (const e of entries) own.set(e.nodeId, (own.get(e.nodeId) ?? 0) + entryScore(e, basis));
  const children = new Map<Id | null, AssessmentNode[]>();
  for (const n of nodes) {
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  const totals = new Map<Id, number>();
  const visit = (node: AssessmentNode): number => {
    let sum = own.get(node.id) ?? 0;
    for (const child of children.get(node.id) ?? []) sum += visit(child);
    const capped = node.scoring.cap === null ? sum : Math.min(sum, node.scoring.cap);
    totals.set(node.id, round(capped));
    return capped;
  };
  for (const root of children.get(null) ?? []) visit(root);
  return totals;
}

export function grandTotal(nodes: AssessmentNode[], totals: Map<Id, number>): number {
  return round(
    nodes.filter((n) => n.parentId === null).reduce((sum, n) => sum + (totals.get(n.id) ?? 0), 0),
  );
}

export function maxEntryScore(scoring: ScoringConfig): number | null {
  if (scoring.multiplierFieldId) return null;
  switch (scoring.mode) {
    case "none":
      return null;
    case "manual":
      return scoring.max;
    case "options":
      return scoring.options.length ? Math.max(...scoring.options.map((o) => o.score)) : 0;
    case "contributor":
      return Math.max(scoring.mainScore, scoring.coScore);
    case "range":
      return scoring.ranges.length ? Math.max(...scoring.ranges.map((r) => r.score)) : 0;
  }
}

export function describeScoring(scoring: ScoringConfig): string {
  let text: string;
  switch (scoring.mode) {
    case "none":
      return scoring.cap === null ? "ไม่มีคะแนน" : `รวมไม่เกิน ${scoring.cap} คะแนน`;
    case "manual":
      text = `กรอกคะแนนเอง ${scoring.min}–${scoring.max} คะแนน`;
      break;
    case "options":
      text = scoring.options.length
        ? `${scoring.options.length} ตัวเลือกคะแนน สูงสุด ${maxEntryScore({ ...scoring, multiplierFieldId: null })} คะแนน`
        : "ตัวเลือกคะแนน (ยังไม่ได้กำหนด)";
      break;
    case "contributor":
      text = `ผู้ดำเนินการหลัก ${scoring.mainScore} · ผู้ร่วม ${scoring.coScore} คะแนน`;
      break;
    case "range":
      text = scoring.ranges.length ? `${scoring.ranges.length} ช่วงคะแนน` : "ช่วงคะแนน (ยังไม่ได้กำหนด)";
      break;
  }
  if (scoring.multiplierFieldId) text += " × จำนวน";
  if (scoring.cap !== null) text += ` · ไม่เกิน ${scoring.cap}`;
  return text;
}

export function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

/** Validates an Admin-assigned approved score against the criterion's scoring rules. */
export function validateApprovedScore(
  node: Pick<AssessmentNode, "scoring" | "fields">,
  approvedScore: number | null,
  decision: EntryDecision,
): string | null {
  if (approvedScore === null) return null;
  if (typeof approvedScore !== "number" || !Number.isFinite(approvedScore)) {
    return "คะแนนที่อนุมัติไม่ถูกต้อง";
  }
  if (approvedScore < 0) return "คะแนนต้องไม่ติดลบ";
  if (decision !== "approved") {
    return "คะแนนที่อนุมัติระบุได้เฉพาะเมื่ออนุมัติรายการ";
  }

  const { scoring } = node;
  if (scoring.cap !== null && approvedScore > scoring.cap) {
    return `คะแนนต้องไม่เกินเพดาน ${scoring.cap}`;
  }

  if (scoring.mode === "none") {
    return approvedScore === 0 ? null : "เกณฑ์นี้ไม่มีคะแนน คะแนนที่อนุมัติต้องเป็น 0 หรือว่าง";
  }

  const baseMax = maxEntryScore({ ...scoring, multiplierFieldId: null });
  if (!scoring.multiplierFieldId) {
    if (scoring.mode === "manual") {
      if (approvedScore < scoring.min || approvedScore > scoring.max) {
        return `คะแนนต้องอยู่ระหว่าง ${scoring.min} ถึง ${scoring.max}`;
      }
      return null;
    }
    if (baseMax !== null && approvedScore > baseMax) {
      return `คะแนนต้องไม่เกิน ${baseMax}`;
    }
    return null;
  }

  const multiplierField = node.fields.find((field) => field.id === scoring.multiplierFieldId);
  if (multiplierField?.max !== null && multiplierField?.max !== undefined) {
    const maxAllowed = round((baseMax ?? 0) * Math.max(0, multiplierField.max));
    if (approvedScore > maxAllowed) {
      return `คะแนนต้องไม่เกิน ${maxAllowed}`;
    }
  }
  return null;
}
