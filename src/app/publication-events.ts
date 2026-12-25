import type { Id } from "@/domain/types";

const CHANNEL_NAME = "scholar-load-compass:publication";
export const PUBLICATION_CHANGE_STORAGE_KEY = "scholar-load-compass:publication-change";

interface PublicationChange {
  type: "publication-changed";
  periodId: Id;
  eventId: string;
}

type PublicationChangeListener = (periodId: Id) => void;

const listeners = new Set<PublicationChangeListener>();
let channel: BroadcastChannel | null = null;
let notificationSequence = 0;

function asPublicationChange(value: unknown): PublicationChange | null {
  if (typeof value !== "object" || value === null) return null;
  const message = value as Partial<PublicationChange>;
  return message.type === "publication-changed" &&
    typeof message.periodId === "string" &&
    typeof message.eventId === "string"
    ? {
        type: "publication-changed",
        periodId: message.periodId,
        eventId: message.eventId,
      }
    : null;
}

function deliver(value: unknown) {
  const message = asPublicationChange(value);
  if (!message) return;
  for (const listener of listeners) listener(message.periodId);
}

function onStorage(event: StorageEvent) {
  if (event.key !== PUBLICATION_CHANGE_STORAGE_KEY || !event.newValue) return;
  try {
    deliver(JSON.parse(event.newValue) as unknown);
  } catch {
    // Ignore storage values that were not written by this publication notifier.
  }
}

function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.addEventListener("message", (event: MessageEvent<unknown>) => deliver(event.data));
    return channel;
  } catch {
    return null;
  }
}

export function subscribeToPublicationChanges(listener: PublicationChangeListener) {
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  getChannel();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
      channel?.close();
      channel = null;
    }
  };
}

/** Broadcasts only the affected period ID; the service rechecks publication authorization. */
export function announcePublicationChange(periodId: Id) {
  const message: PublicationChange = {
    type: "publication-changed",
    periodId,
    eventId: `${Date.now()}-${++notificationSequence}`,
  };
  if (typeof BroadcastChannel !== "undefined") {
    let sender: BroadcastChannel | null = null;
    try {
      sender = new BroadcastChannel(CHANNEL_NAME);
      sender.postMessage(message);
      sender.close();
      return;
    } catch {
      sender?.close();
      // Fall through to the storage-event transport if BroadcastChannel is unavailable.
    }
  }
  try {
    window.localStorage.setItem(PUBLICATION_CHANGE_STORAGE_KEY, JSON.stringify(message));
  } catch {
    // The service remains authoritative; a later focus or mount will recheck access.
  }
}
