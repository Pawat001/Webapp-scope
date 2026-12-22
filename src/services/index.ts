/**
 * Single place where the app chooses its data source.
 * Today: the prototype service (browser storage). Later: return an HTTP-backed
 * implementation of AssessmentService here and nothing else in the app changes.
 */
import type { AssessmentService } from "./assessment-service";
import { createMockService, type MockAssessmentService } from "./mock/mock-service";
import { browserFileStore, browserKeyValueStore } from "./mock/stores";
import { browserAuthSessionStore, readSessionUserId } from "./session-store";
import { createMockAuth } from "./mock/auth";
import type { AuthService } from "./auth-service";
import { buildSeed } from "./mock/seed";

let instance: MockAssessmentService | null = null;
let authInstance: AuthService | null = null;

function mock(): MockAssessmentService {
  instance ??= createMockService({
    kv: browserKeyValueStore(),
    files: browserFileStore(),
    getActorId: () => readSessionUserId(),
    delayMs: 180,
  });
  return instance;
}

/** Browser only: call from effects, event handlers or queries, never during server rendering. */
export function getService(): AssessmentService {
  return mock();
}

export function getAuthService(): AuthService {
  authInstance ??= createMockAuth({
    store: browserAuthSessionStore(),
    getUsers: async () => buildSeed(Date.now()).users,
  });
  return authInstance;
}

export const IS_PROTOTYPE_DATA = true;

export function resetPrototypeData(): Promise<void> {
  return mock().reset();
}

export { ServiceError } from "./assessment-service";
export type * from "./assessment-service";
