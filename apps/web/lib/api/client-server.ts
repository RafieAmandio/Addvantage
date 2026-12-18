import { cookies } from "next/headers";
import { serverConfig } from "@/lib/config/server";
import { isMockMode } from "@/lib/config/public";

const API_BASE = serverConfig.API_INTERNAL_URL ?? serverConfig.NEXT_PUBLIC_API_URL;
// A stuck read fails into each caller's empty fallback instead of holding the page forever.
const READ_TIMEOUT_MS = 10_000;

function getAccessToken(): string | null {
  const cookieStore = cookies();
  return cookieStore.get("access_token")?.value ?? null;
}

// Demo has no API: answer from fixtures and live market data instead (lib/mock/api.ts).
const demo = async (method: string, path: string, body?: unknown) => (await import("@/lib/mock/api")).demoApi(method, path, body);

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  total?: number;
  page?: number;
  limit?: number;
}

export async function apiGet<T>(path: string, opts?: { token?: string }): Promise<T> {
  if (isMockMode()) return (await demo("GET", path)) as T;
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers,
    cache: "no-store",
    // Not on the profile: a slow /users/me must never read as "no access" and lock a paid page.
    signal: path === "/users/me" ? undefined : AbortSignal.timeout(READ_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  const json = (await res.json()) as ApiResponse<T>;
  return json.data;
}

export async function apiPost<T>(path: string, body?: unknown, opts?: { token?: string }): Promise<T> {
  if (isMockMode()) return (await demo("POST", path, body)) as T;
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  if (!res.ok) {
    // Status and the API's message ride along so callers can tell a 409 from a 500.
    const message = ((await res.json().catch(() => null)) as { message?: string } | null)?.message;
    throw Object.assign(new Error(`API ${res.status}: ${path}`), { status: res.status, apiMessage: message });
  }

  const json = (await res.json()) as ApiResponse<T>;
  return json.data;
}

export async function apiPostForm<T>(
  path: string,
  formData: FormData,
  opts?: { token?: string },
): Promise<T> {
  if (isMockMode()) return (await demo("POST", path)) as T;
  const token = opts?.token ?? getAccessToken();
  // No Content-Type header — fetch sets the multipart boundary from the FormData body.
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: formData,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  const json = (await res.json()) as ApiResponse<T>;
  return json.data;
}

export async function apiPut<T>(path: string, body?: unknown, opts?: { token?: string }): Promise<T> {
  if (isMockMode()) return (await demo("PUT", path)) as T;
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  const json = (await res.json()) as ApiResponse<T>;
  return json.data;
}

export async function apiDelete(path: string, opts?: { token?: string }): Promise<void> {
  if (isMockMode()) return void (await demo("DELETE", path));
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "DELETE",
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
}

export async function apiStream(
  path: string,
  body: unknown,
  onChunk: (text: string) => void,
  opts?: { token?: string },
): Promise<void> {
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  if (!res.body) return;

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    onChunk(decoder.decode(value, { stream: true }));
  }
}

export async function apiGetRaw<T>(path: string, opts?: { token?: string }): Promise<ApiResponse<T>> {
  const token = opts?.token ?? getAccessToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  return (await res.json()) as ApiResponse<T>;
}

export { API_BASE };
