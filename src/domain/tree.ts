/** Pure hierarchy operations on a flat list of nodes linked by `parentId`. */
import type { AssessmentNode, Id } from "./types";

export interface FlatNode {
  node: AssessmentNode;
  depth: number;
  /** Auto-calculated outline number such as "1.2.3". Empty for archived criteria. */
  number: string;
  hasChildren: boolean;
}

type TreeNode = Pick<AssessmentNode, "id" | "parentId" | "order" | "status">;

export function sortedChildren<T extends TreeNode>(nodes: T[], parentId: Id | null): T[] {
  return nodes.filter((n) => n.parentId === parentId).sort((a, b) => a.order - b.order);
}

export function flattenTree<T extends TreeNode>(
  nodes: T[],
  options: { includeArchived?: boolean } = {},
): Array<Omit<FlatNode, "node"> & { node: T }> {
  const includeArchived = options.includeArchived ?? false;
  const byParent = new Map<Id | null, T[]>();
  for (const n of nodes) {
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.order - b.order);

  const out: Array<Omit<FlatNode, "node"> & { node: T }> = [];
  const walk = (parentId: Id | null, depth: number, prefix: string) => {
    let index = 0;
    for (const node of byParent.get(parentId) ?? []) {
      const archived = node.status === "archived";
      if (archived && !includeArchived) continue;
      let number = "";
      if (!archived) {
        index += 1;
        number = prefix ? `${prefix}.${index}` : `${index}`;
      }
      const kids = (byParent.get(node.id) ?? []).filter(
        (k) => includeArchived || k.status !== "archived",
      );
      out.push({ node, depth, number, hasChildren: kids.length > 0 });
      walk(node.id, depth + 1, number || prefix);
    }
  };
  walk(null, 0, "");
  return out;
}

export function numberingMap(nodes: AssessmentNode[]): Map<Id, string> {
  return new Map(flattenTree(nodes, { includeArchived: true }).map((f) => [f.node.id, f.number]));
}

export function descendantIds(nodes: AssessmentNode[], id: Id): Id[] {
  const out: Id[] = [];
  const stack = [id];
  while (stack.length) {
    const current = stack.pop();
    if (current === undefined) break;
    for (const n of nodes) {
      if (n.parentId === current) {
        out.push(n.id);
        stack.push(n.id);
      }
    }
  }
  return out;
}

export function ancestorIds(nodes: AssessmentNode[], id: Id): Id[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: Id[] = [];
  let current = byId.get(id)?.parentId ?? null;
  while (current) {
    out.push(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return out;
}

export function rootOf(nodes: AssessmentNode[], id: Id): Id {
  const chain = ancestorIds(nodes, id);
  return chain[chain.length - 1] ?? id;
}

function reorder(nodes: AssessmentNode[], parentId: Id | null, orderedIds: Id[]): AssessmentNode[] {
  const position = new Map(orderedIds.map((id, i) => [id, i]));
  return nodes.map((n) => {
    const pos = position.get(n.id);
    return pos === undefined ? n : { ...n, parentId, order: pos };
  });
}

/** Adds a node under `parentId` at `index` (end when omitted). */
export function insertNode(
  nodes: AssessmentNode[],
  node: AssessmentNode,
  parentId: Id | null,
  index?: number,
): AssessmentNode[] {
  const siblings = sortedChildren(nodes, parentId).map((n) => n.id);
  const at = Math.max(0, Math.min(index ?? siblings.length, siblings.length));
  siblings.splice(at, 0, node.id);
  return reorder([...nodes, { ...node, parentId }], parentId, siblings);
}

/** Moves a node (with its subtree) to another parent and position. */
export function moveNode(
  nodes: AssessmentNode[],
  id: Id,
  newParentId: Id | null,
  index: number,
): AssessmentNode[] {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new Error("ไม่พบเกณฑ์นี้");
  if (newParentId === id || (newParentId && descendantIds(nodes, id).includes(newParentId))) {
    throw new Error("ไม่สามารถย้ายเกณฑ์ไปไว้ภายใต้ตัวเองได้");
  }
  if (newParentId && !nodes.some((n) => n.id === newParentId)) {
    throw new Error("ไม่พบเกณฑ์ปลายทาง");
  }
  const oldParentId = node.parentId;
  const target = sortedChildren(nodes, newParentId)
    .map((n) => n.id)
    .filter((x) => x !== id);
  const at = Math.max(0, Math.min(index, target.length));
  target.splice(at, 0, id);
  let next = reorder(nodes, newParentId, target);
  if (oldParentId !== newParentId) {
    next = reorder(
      next,
      oldParentId,
      sortedChildren(next, oldParentId).map((n) => n.id),
    );
  }
  return next;
}

export function moveSibling(nodes: AssessmentNode[], id: Id, direction: -1 | 1): AssessmentNode[] {
  const node = nodes.find((n) => n.id === id);
  if (!node) return nodes;
  const siblings = sortedChildren(nodes, node.parentId).map((n) => n.id);
  const from = siblings.indexOf(id);
  const to = from + direction;
  if (to < 0 || to >= siblings.length) return nodes;
  return moveNode(nodes, id, node.parentId, to);
}

export function removeSubtree(nodes: AssessmentNode[], id: Id): AssessmentNode[] {
  const node = nodes.find((n) => n.id === id);
  if (!node) return nodes;
  const doomed = new Set([id, ...descendantIds(nodes, id)]);
  const rest = nodes.filter((n) => !doomed.has(n.id));
  return reorder(
    rest,
    node.parentId,
    sortedChildren(rest, node.parentId).map((n) => n.id),
  );
}

/** Copies nodes with fresh ids, keeping the parent-child structure intact. */
export function cloneNodes(
  nodes: AssessmentNode[],
  makeId: () => Id,
  overrides: Partial<Pick<AssessmentNode, "versionId">> = {},
): { nodes: AssessmentNode[]; idMap: Map<Id, Id> } {
  const idMap = new Map<Id, Id>(nodes.map((n) => [n.id, makeId()]));
  const cloned = nodes.map((n) => {
    const copy = structuredClone(n);
    return {
      ...copy,
      ...overrides,
      id: idMap.get(n.id) ?? n.id,
      parentId: n.parentId ? (idMap.get(n.parentId) ?? n.parentId) : null,
    };
  });
  return { nodes: cloned, idMap };
}

/** Duplicates a criterion and everything under it, placed right after the original. */
export function duplicateSubtree(
  nodes: AssessmentNode[],
  id: Id,
  makeId: () => Id,
): { nodes: AssessmentNode[]; createdId: Id } {
  const original = nodes.find((n) => n.id === id);
  if (!original) throw new Error("ไม่พบเกณฑ์นี้");
  const subtree = [original, ...nodes.filter((n) => descendantIds(nodes, id).includes(n.id))];
  const { nodes: copies, idMap } = cloneNodes(subtree, makeId);
  const createdId = idMap.get(id) ?? id;
  const prepared = copies.map((c) =>
    c.id === createdId
      ? { ...c, parentId: original.parentId, title: `${original.title} (สำเนา)`, status: "active" as const }
      : c,
  );
  const siblings = sortedChildren(nodes, original.parentId).map((n) => n.id);
  siblings.splice(siblings.indexOf(id) + 1, 0, createdId);
  return { nodes: reorder([...nodes, ...prepared], original.parentId, siblings), createdId };
}

export function setSubtreeStatus(
  nodes: AssessmentNode[],
  id: Id,
  status: AssessmentNode["status"],
): AssessmentNode[] {
  // Restoring a criterion also restores its ancestors so it becomes reachable again.
  const affected = new Set([id, ...descendantIds(nodes, id)]);
  if (status === "active") for (const a of ancestorIds(nodes, id)) affected.add(a);
  return nodes.map((n) => (affected.has(n.id) ? { ...n, status } : n));
}
