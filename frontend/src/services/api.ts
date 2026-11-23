const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";
let accessToken: string | null = null;
let currentAccount: any = null;

type ApiResponse = { data: any };
class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function send(path: string, method = "GET", body?: unknown, retry = true): Promise<any> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = "Bearer " + accessToken;
  const response = await fetch(API_BASE + path, {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (response.status === 401 && retry && path !== "/api/v1/auth/refresh" && path !== "/api/v1/auth/login") {
    try {
      const refreshed = await send("/api/v1/auth/refresh", "POST", undefined, false);
      accessToken = refreshed.access_token;
      return send(path, method, body, false);
    } catch {
      accessToken = null;
      currentAccount = null;
    }
  }
  if (!response.ok) {
    const message = payload?.detail || payload?.message || payload?.error || "The request could not be completed.";
    throw new ApiError(String(message), response.status, payload);
  }
  return payload;
}

function readHashQuery(name: string): string | null {
  const hash = window.location.hash || "";
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  return new URLSearchParams(query).get(name);
}

export const auth = {
  async getUser() {
    if (window.location.hash.startsWith("#/verify-email")) {
      const token = readHashQuery("token");
      if (token) {
        try { await send("/api/v1/auth/verify-email", "POST", { token }, false); }
        finally { window.history.replaceState(null, "", window.location.pathname + window.location.search + "#/"); }
      }
    }
    if (window.location.hash.startsWith("#/reset-password")) return null;
    try {
      if (!accessToken) {
        const refreshed = await send("/api/v1/auth/refresh", "POST", undefined, false);
        accessToken = refreshed.access_token;
      }
      const account = await send("/api/v1/users/me");
      currentAccount = { ...account, name: account.full_name || account.name || "" };
      return currentAccount;
    } catch {
      accessToken = null;
      currentAccount = null;
      return null;
    }
  },
  async signInWithPassword(email: string, password: string) {
    const result = await send("/api/v1/auth/login", "POST", { email, password }, false);
    accessToken = result.access_token;
    currentAccount = { ...result.user, name: result.user.full_name || result.user.name || "" };
    return currentAccount;
  },
  async register(fullName: string, email: string, password: string) {
    return send("/api/v1/auth/register", "POST", { full_name: fullName, email, password }, false);
  },
  async verifyEmail(token: string) {
    return send("/api/v1/auth/verify-email", "POST", { token }, false);
  },
  async forgotPassword(email: string) {
    return send("/api/v1/auth/forgot-password", "POST", { email }, false);
  },
  async resetPassword(token: string, password: string) {
    return send("/api/v1/auth/reset-password", "POST", { token, password }, false);
  },
  async signInWithPrivy(privyAccessToken: string, identityToken: string) {
    const result = await send("/api/v1/auth/privy", "POST", {
      access_token: privyAccessToken,
      identity_token: identityToken,
    }, false);
    accessToken = result.access_token;
    currentAccount = { ...result.user, name: result.user.full_name || result.user.name || "" };
    return currentAccount;
  },
  async signOut() {
    try { await send("/api/v1/auth/logout", "POST", undefined, false); }
    finally { accessToken = null; currentAccount = null; }
  },
};

export const api = {
  async get(path: string): Promise<ApiResponse> {
    return { data: await send(path, "GET") };
  },
  async post(path: string, body?: unknown): Promise<ApiResponse> {
    return { data: await send(path, "POST", body) };
  },
  async put(path: string, body?: unknown): Promise<ApiResponse> {
    return { data: await send(path, "PUT", body) };
  },
  async patch(path: string, body?: unknown): Promise<ApiResponse> {
    return { data: await send(path, "PATCH", body) };
  },
  async delete(path: string): Promise<ApiResponse> {
    return { data: await send(path, "DELETE") };
  },
};

export { ApiError };
