import { ancestorIds, flattenTree, rootOf, type FlatNode } from "@/domain/tree";
import type { AssessmentNode, Id } from "@/domain/types";

export type StatusFilter = "active" | "archived" | "all";

export interface CriteriaFilters {
  search: string;
  category: Id | "all";
  status: StatusFilter;
}

export interface CriteriaRow extends FlatNode {
  /** Shown only to give context to a matching descendant. */
  context: boolean;
}

export function isFiltering(filters: CriteriaFilters): boolean {
  return filters.search.trim() !== "" || filters.category !== "all" || filters.status !== "active";
}

/** Rows to display, honouring search, filters and collapsed branches. */
export function buildRows(nodes: AssessmentNode[], filters: CriteriaFilters, collapsed: Set<Id>): CriteriaRow[] {
  const flat = flattenTree(nodes, { includeArchived: filters.status !== "active" });
  if (!isFiltering(filters)) {
    const hidden = new Set<Id>();
    return flat
      .filter(({ node }) => {
        const parentHidden = node.parentId !== null && (hidden.has(node.parentId) || collapsed.has(node.parentId));
        if (parentHidden) hidden.add(node.id);
        return !parentHidden;
      })
      .map((row) => ({ ...row, context: false }));
  }
  const term = filters.search.trim().toLowerCase();
  const matches = new Set<Id>();
  for (const { node, number } of flat) {
    const textOk = term === "" || node.title.toLowerCase().includes(term) || number.startsWith(term);
    const categoryOk = filters.category === "all" || rootOf(nodes, node.id) === filters.category;
    const statusOk = filters.status === "all" || node.status === filters.status;
    if (textOk && categoryOk && statusOk) matches.add(node.id);
  }
  const visible = new Set<Id>(matches);
  for (const id of matches) for (const ancestor of ancestorIds(nodes, id)) visible.add(ancestor);
  return flat.filter((row) => visible.has(row.node.id)).map((row) => ({ ...row, context: !matches.has(row.node.id) }));
}
