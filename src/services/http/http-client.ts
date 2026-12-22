/**
 * Shared HTTP client for the future real API. Nothing calls it yet: no backend endpoint exists.
 * A backend-backed `AssessmentService` should be built on top of this client and map API
 * responses to the domain types (adapter layer), following docs/API_PROPOSAL.md.
 */
import { ServiceError } from "../assessment-service";

export interface HttpClientConfig {
  baseUrl: string;
  /** Supplies the access token from the existing sign-in system. */
  getAccessToken: () => string | null | Promise<string | null>;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  signal?: AbortSignal;
}

function toServiceError(status: number, message: string): ServiceError {
  if (status === 404) return new ServiceError("NOT_FOUND", message);
  if (status === 401 || status === 403) return new ServiceError("FORBIDDEN", message);
  if (status === 409) return new ServiceError("CONFLICT", message);
  if (status === 423) return new ServiceError("VERSION_LOCKED", message);
  if (status === 400 || status === 422) return new ServiceError("VALIDATION", message);
  return new ServiceError("UNKNOWN", message);
}

export function createHttpClient(config: HttpClientConfig) {
  const buildUrl = (path: string, query?: RequestOptions["query"]) => {
    const url = new URL(path.replace(/^\//, ""), config.baseUrl.replace(/\/?$/, "/"));
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  };

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const token = await config.getAccessToken();
    const isForm = options.body instanceof FormData;
    const init: RequestInit = {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
      },
    };
    if (options.signal) init.signal = options.signal;
    if (options.body !== undefined) {
      init.body = isForm ? (options.body as FormData) : JSON.stringify(options.body);
    }
    let response: Response;
    try {
      response = await fetch(buildUrl(path, options.query), init);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ServiceError("NETWORK", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง");
    }
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      throw toServiceError(response.status, payload?.message ?? `คำขอล้มเหลว (${response.status})`);
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  /** Upload with progress reporting (fetch cannot report upload progress). */
  function upload<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      void Promise.resolve(config.getAccessToken()).then((token) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", buildUrl(path));
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText) as T);
          else reject(toServiceError(xhr.status, `อัปโหลดไม่สำเร็จ (${xhr.status})`));
        };
        xhr.onerror = () => reject(new ServiceError("NETWORK", "อัปโหลดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"));
        xhr.send(form);
      });
    });
  }

  return { request, upload };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
