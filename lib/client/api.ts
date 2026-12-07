export class ApiError extends Error {
  constructor(message: string, public status: number, public data: any = {}) {
    super(message);
    this.name = "ApiError";
  }
}

/** Time clashes the server reported: teacher clashes can be confirmed, student clashes cannot. */
export function clashOf(e: unknown): { kind: "teacher" | "student"; lines: string[] } | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null;
  const code = e.data?.code;
  if (code !== "teacher_conflict" && code !== "student_conflict") return null;
  return { kind: code === "teacher_conflict" ? "teacher" : "student", lines: Array.isArray(e.data?.conflicts) ? e.data.conflicts.map(String) : [] };
}

// A 401 from these endpoints is a form error (wrong password), not an expired session.
const NO_REDIRECT_ON_401 = ["/api/auth/login", "/api/auth/me"];

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", 0);
  }
  const body: any = await res.json().catch(() => ({}));
  if (res.ok) return body as T;

  const message = typeof body?.error === "string" && body.error ? body.error : `Lỗi máy chủ (${res.status})`;
  if (res.status === 401 && !NO_REDIRECT_ON_401.some((p) => path.startsWith(p)) && typeof window !== "undefined") {
    window.location.assign("/login?next=" + encodeURIComponent(window.location.pathname));
  }
  throw new ApiError(message, res.status, body);
}

export const apiGet = <T = unknown>(path: string) => request<T>(path, { method: "GET" });

export const apiPost = <T = unknown>(path: string, body?: unknown) =>
  request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export const swrFetcher = <T = unknown>(path: string) => apiGet<T>(path);

export const apiDelete = <T = unknown>(path: string, body?: unknown) =>
  request<T>(path, body === undefined ? { method: "DELETE" } : { method: "DELETE", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
export const apiPut = <T = unknown>(path: string, body: unknown) =>
  request<T>(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const apiPatch = <T = unknown>(path: string, body: unknown) =>
  request<T>(path, { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

/** Multipart upload (FormData); same error handling as the JSON helpers. */
export const apiUpload = <T = unknown>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form });
