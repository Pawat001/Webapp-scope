import { formatDate } from "@/domain/format";
import { flattenTree, type FlatNode } from "@/domain/tree";
import type { AssessmentField, AssessmentNode, FieldValue, Id, WorkEntry } from "@/domain/types";
import { isFileField } from "@/domain/validation";

/** A short human name for an entry, taken from its first filled text box. */
export function entryTitle(node: AssessmentNode, entry: WorkEntry, index: number): string {
  for (const field of node.fields) {
    if (field.type !== "text" && field.type !== "textarea") continue;
    const value = entry.values[field.id];
    if (typeof value === "string" && value.trim()) {
      const next = node.fields.find((f) => f !== field && f.type === "text" && typeof entry.values[f.id] === "string" && entry.values[f.id]);
      const extra = next ? entry.values[next.id] : null;
      return typeof extra === "string" && field.maxLength !== null && field.maxLength <= 20 ? `${value} ${extra}` : value;
    }
  }
  return `รายการที่ ${index + 1}`;
}

export function displayValue(field: AssessmentField, value: FieldValue | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const label = (id: string) => field.options.find((o) => o.id === id)?.label ?? id;
  if (typeof value === "boolean") return value ? "ใช่" : "ไม่ใช่";
  if (typeof value === "number") return value.toLocaleString("th-TH");
  if (Array.isArray(value)) return value.length ? value.map(label).join(", ") : "—";
  if (typeof value === "object") return value.from || value.to ? `${formatDate(value.from)} – ${formatDate(value.to)}` : "—";
  if (field.type === "select" || field.type === "radio") return label(value);
  if (field.type === "date") return formatDate(value);
  return value;
}

export function dataFields(node: AssessmentNode): AssessmentField[] {
  return node.fields.filter((f) => f.visible && !isFileField(f.type));
}

export function fileFields(node: AssessmentNode): AssessmentField[] {
  return node.fields.filter((f) => f.visible && isFileField(f.type));
}

/** Criteria to show for a submission: active ones, plus archived ones that already hold entries. */
export function visibleRows(nodes: AssessmentNode[], entries: WorkEntry[]): FlatNode[] {
  const used = new Set<Id>(entries.map((e) => e.nodeId));
  return flattenTree(nodes, { includeArchived: true }).filter(({ node }) => node.status === "active" || used.has(node.id));
}

export function groupByNode(entries: WorkEntry[]): Map<Id, WorkEntry[]> {
  const map = new Map<Id, WorkEntry[]>();
  for (const entry of entries) {
    const list = map.get(entry.nodeId) ?? [];
    list.push(entry);
    map.set(entry.nodeId, list);
  }
  return map;
}
