import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, keys, useNodeUsage, useNodes } from "@/app/queries";
import type { SaveState } from "@/components/common/page";
import type { AssessmentNode, Id } from "@/domain/types";
import { getService, type NodePatch } from "@/services";

const SAVE_DELAY_MS = 500;

/**
 * Criteria of one version, with optimistic edits.
 * Text edits update the screen at once and are saved shortly after typing stops;
 * structural changes (add, move, delete…) are saved immediately.
 */
export function useCriteria(versionId: Id | undefined) {
  const queryClient = useQueryClient();
  const nodesQuery = useNodes(versionId);
  const usageQuery = useNodeUsage(versionId);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const pending = useRef(new Map<Id, NodePatch>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setNodes = useCallback(
    (next: AssessmentNode[]) => {
      if (versionId) queryClient.setQueryData(keys.nodes(versionId), next);
    },
    [queryClient, versionId],
  );

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const batch = [...pending.current.entries()];
    pending.current.clear();
    if (batch.length === 0) return;
    setSaveState("saving");
    try {
      for (const [id, patch] of batch) await getService().updateNode(id, patch);
      setSaveState("saved");
    } catch (error) {
      setSaveState("error");
      toast.error(errorMessage(error));
      if (versionId) void queryClient.invalidateQueries({ queryKey: keys.nodes(versionId) });
    }
  }, [queryClient, versionId]);

  // Save anything still waiting when leaving the screen or switching version.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const patchNode = useCallback(
    (id: Id, patch: NodePatch) => {
      if (!versionId) return;
      queryClient.setQueryData<AssessmentNode[]>(keys.nodes(versionId), (current) =>
        current?.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      );
      pending.current.set(id, { ...pending.current.get(id), ...patch });
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush, queryClient, versionId],
  );

  /** Runs a structural change after pending edits are saved; returns undefined on failure. */
  const structural = useCallback(
    async <T>(work: () => Promise<T>, apply: (result: T) => AssessmentNode[], success?: string) => {
      await flush();
      setSaveState("saving");
      try {
        const result = await work();
        setNodes(apply(result));
        setSaveState("saved");
        if (success) toast.success(success);
        void queryClient.invalidateQueries({ queryKey: keys.versions });
        return result;
      } catch (error) {
        setSaveState("error");
        toast.error(errorMessage(error));
        return undefined;
      }
    },
    [flush, queryClient, setNodes],
  );

  const service = getService;
  return {
    nodes: nodesQuery.data,
    usage: usageQuery.data ?? {},
    isLoading: nodesQuery.isLoading,
    error: nodesQuery.error,
    refetch: nodesQuery.refetch,
    saveState,
    patchNode,
    flush,
    addNode: (parentId: Id | null, title: string) =>
      structural(() => service().createNode(versionId ?? "", { parentId, title }), (r) => r.nodes),
    moveNode: (id: Id, parentId: Id | null, index: number) =>
      structural(() => service().moveNode(id, parentId, index), (r) => r),
    duplicateNode: (id: Id) => structural(() => service().duplicateNode(id), (r) => r.nodes, "ทำสำเนาเกณฑ์แล้ว"),
    removeNode: (id: Id) => structural(() => service().removeNode(id), (r) => r.nodes),
    setStatus: (id: Id, status: AssessmentNode["status"]) =>
      structural(
        () => service().setNodeStatus(id, status),
        (r) => r,
        status === "archived" ? "เก็บเกณฑ์เข้าคลังแล้ว" : "นำเกณฑ์กลับมาใช้แล้ว",
      ),
  };
}

export type CriteriaController = ReturnType<typeof useCriteria>;
