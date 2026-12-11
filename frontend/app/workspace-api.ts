const origin = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1"
  ? ""
  : process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://127.0.0.1:8000";

export function advisoryAudioUrl(id: number) {
  return origin + "/api/advisories/" + id + "/audio";
}

export type Role = "farmer" | "officer" | "vendor" | "company" | "admin";
export type Account = { id: number; name: string; email: string; role: Role; status: string; locale: "bn" | "en"; owner_access?: boolean; demo_mode?: boolean; teacher_demo?: boolean };

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string[]> = {}) {
    super(message);
  }
}

export function submissionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export async function api<T>(path: string, method = "GET", data?: object, submission?: string, options?: Pick<RequestInit, "signal" | "credentials">): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": localStorage.getItem("agriculms-language") ?? "bn",
  };
  if (method !== "GET" && options?.credentials !== "omit") {
    const csrf = await fetch(origin + "/sanctum/csrf-cookie", { credentials: "include", headers });
    if (!csrf.ok) throw new ApiError(csrf.status, "CSRF");
    const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("XSRF-TOKEN="));
    if (cookie) headers["X-XSRF-TOKEN"] = decodeURIComponent(cookie.slice("XSRF-TOKEN=".length));
    headers["Content-Type"] = "application/json";
    if (submission) headers["X-Submission-Id"] = submission;
  }
  if (data) headers["Content-Type"] = "application/json";
  const response = await fetch(origin + "/api" + path, {
    method, headers, credentials: "include", cache: "no-store", referrerPolicy: "strict-origin-when-cross-origin",
    body: data ? JSON.stringify(data) : undefined,
    ...options,
  });
  let payload;
  if (response.status !== 204) {
    if (!response.headers.get("content-type")?.includes("json")) throw new ApiError(response.status, "Expected a JSON response");
    payload = await response.json();
  }
  if (!response.ok) throw new ApiError(response.status, payload?.message, payload?.errors);
  return payload as T;
}
