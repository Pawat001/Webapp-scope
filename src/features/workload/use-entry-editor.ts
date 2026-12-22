import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, keys } from "@/app/queries";
import type { SaveState } from "@/components/common/page";
import { computeEntryScore } from "@/domain/scoring";
import type { AssessmentNode, Attachment, Id, WorkEntry } from "@/domain/types";
import { getService, type EntryPatch, type SubmissionBundle } from "@/services";

const AUTOSAVE_DELAY_MS = 700;

/** Draft editing for one assessment: instant on screen, saved automatically after a short pause. */
export function useEntryEditor(submissionId: Id | undefined) {
  const queryClient = useQueryClient();
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const pending = useRef(new Map<Id, EntryPatch>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateBundle = useCallback(
    (change: (entries: WorkEntry[]) => WorkEntry[]) => {
      if (!submissionId) return;
      queryClient.setQueryData<SubmissionBundle>(keys.bundle(submissionId), (bundle) =>
        bundle ? { ...bundle, entries: change(bundle.entries) } : bundle,
      );
    },
    [queryClient, submissionId],
  );

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const batch = [...pending.current.entries()];
    pending.current.clear();
    if (batch.length === 0) return true;
    setSaveState("saving");
    try {
      for (const [id, patch] of batch) await getService().updateEntry(id, patch);
      setSaveState("saved");
      return true;
    } catch (error) {
      setSaveState("error");
      toast.error(errorMessage(error));
      if (submissionId) void queryClient.invalidateQueries({ queryKey: keys.bundle(submissionId) });
      return false;
    }
  }, [queryClient, submissionId]);

  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const patchEntry = useCallback(
    (entry: WorkEntry, node: AssessmentNode, patch: EntryPatch) => {
      const merged = { ...entry, ...patch };
      const next: WorkEntry = { ...merged, proposedScore: computeEntryScore(node.scoring, merged) };
      updateBundle((entries) => entries.map((e) => (e.id === entry.id ? next : e)));
      pending.current.set(entry.id, { ...pending.current.get(entry.id), ...patch });
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush, updateBundle],
  );

  const guarded = useCallback(
    async <T>(work: () => Promise<T>): Promise<T | undefined> => {
      if (!(await flush())) return undefined;
      setSaveState("saving");
      try {
        const result = await work();
        setSaveState("saved");
        return result;
      } catch (error) {
        setSaveState("error");
        toast.error(errorMessage(error));
        return undefined;
      }
    },
    [flush],
  );

  const addEntry = useCallback(
    async (nodeId: Id) => {
      const entry = await guarded(() => getService().createEntry(submissionId ?? "", nodeId));
      if (entry) updateBundle((entries) => [...entries, entry]);
      return entry;
    },
    [guarded, submissionId, updateBundle],
  );

  const deleteEntry = useCallback(
    async (id: Id) => {
      pending.current.delete(id);
      const done = await guarded(async () => {
        await getService().deleteEntry(id);
        return true;
      });
      if (done) updateBundle((entries) => entries.filter((e) => e.id !== id));
    },
    [guarded, updateBundle],
  );

  /** Attachment calls return the stored entry; only its file list is merged so unsaved typing is kept. */
  const setAttachments = useCallback(
    (entryId: Id, attachments: Attachment[]) =>
      updateBundle((entries) => entries.map((e) => (e.id === entryId ? { ...e, attachments } : e))),
    [updateBundle],
  );

  return { saveState, patchEntry, flush, addEntry, deleteEntry, setAttachments, guarded };
}

export type EntryEditor = ReturnType<typeof useEntryEditor>;
