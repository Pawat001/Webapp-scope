/** Data hooks: the only place where screens talk to the service layer for reads. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import type { Id } from "@/domain/types";
import { getService } from "@/services";

export const keys = {
  periods: ["periods"] as const,
  versions: ["versions"] as const,
  nodes: (versionId: Id) => ["nodes", versionId] as const,
  usage: (versionId: Id) => ["usage", versionId] as const,
  summaries: (periodId: Id) => ["summaries", periodId] as const,
  bundle: (submissionId: Id) => ["bundle", submissionId] as const,
  personnelWorkload: (submissionId: Id) => ["personnel-workload", submissionId] as const,
  mySubmissions: (userId: Id) => ["my-submissions", userId] as const,
  audit: ["audit"] as const,
};

export function usePeriods() {
  return useQuery({ queryKey: keys.periods, queryFn: () => getService().listPeriods() });
}

export function useVersions() {
  return useQuery({ queryKey: keys.versions, queryFn: () => getService().listVersions() });
}

export function useNodes(versionId: Id | undefined) {
  return useQuery({
    queryKey: keys.nodes(versionId ?? "none"),
    queryFn: () => getService().listNodes(versionId ?? ""),
    enabled: Boolean(versionId),
  });
}

export function useNodeUsage(versionId: Id | undefined) {
  return useQuery({
    queryKey: keys.usage(versionId ?? "none"),
    queryFn: () => getService().getNodeUsage(versionId ?? ""),
    enabled: Boolean(versionId),
  });
}

export function useSummaries(periodId: Id | undefined) {
  return useQuery({
    queryKey: keys.summaries(periodId ?? "none"),
    queryFn: () => getService().listSubmissionSummaries(periodId ?? ""),
    enabled: Boolean(periodId),
  });
}

export function useBundle(submissionId: Id | undefined) {
  return useQuery({
    queryKey: keys.bundle(submissionId ?? "none"),
    queryFn: () => getService().getSubmissionBundle(submissionId ?? ""),
    enabled: Boolean(submissionId),
    retry: false,
  });
}

export function usePersonnelWorkloadView(submissionId: Id | undefined) {
  return useQuery({
    queryKey: keys.personnelWorkload(submissionId ?? "none"),
    queryFn: () => getService().getPersonnelWorkloadView(submissionId ?? ""),
    enabled: Boolean(submissionId),
    retry: false,
  });
}

export function useAudit(limit = 8) {
  return useQuery({ queryKey: [...keys.audit, limit], queryFn: () => getService().listAudit(limit) });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง";
}

/** Runs a write, shows a message on failure and returns undefined instead of throwing. */
export function useAction() {
  const queryClient = useQueryClient();
  const run = useCallback(async <T>(work: () => Promise<T>, success?: string): Promise<T | undefined> => {
    try {
      const result = await work();
      if (success) toast.success(success);
      return result;
    } catch (error) {
      toast.error(errorMessage(error));
      return undefined;
    }
  }, []);
  return { run, queryClient };
}
