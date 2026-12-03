/**
 * API client for KIOT FOOD (Cloudflare Workers + D1 backend).
 * Provides a clean query & auth interface for the UI skeleton.
 */

export interface AuthUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, any>;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

export interface ApiError {
  message: string;
  status?: number;
}

export interface ApiResult<T = any> {
  data: T | null;
  error: ApiError | null;
}

type FilterOp = { col: string; op: string; val: any };

class QueryBuilder implements PromiseLike<ApiResult<any>> {
  private table: string;
  private method: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private columns = "*";
  private payload: any = null;
  private filters: FilterOp[] = [];
  private orderBy: { col: string; ascending: boolean }[] = [];
  private limitCount: number | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) {
    this.table = table;
  }

  select(columns = "*") {
    if (this.method === "select") {
      this.columns = columns;
    }
    return this;
  }

  insert(values: any) {
    this.method = "insert";
    this.payload = values;
    return this;
  }

  update(values: any) {
    this.method = "update";
    this.payload = values;
    return this;
  }

  upsert(values: any, _opts?: { onConflict?: string }) {
    this.method = "upsert";
    this.payload = values;
    return this;
  }

  delete() {
    this.method = "delete";
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push({ col, op: "eq", val });
    return this;
  }

  neq(col: string, val: any) {
    this.filters.push({ col, op: "neq", val });
    return this;
  }

  in(col: string, val: any[]) {
    this.filters.push({ col, op: "in", val });
    return this;
  }

  is(col: string, val: any) {
    this.filters.push({ col, op: "is", val });
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push({ col, op: "ilike", val });
    return this;
  }

  gte(col: string, val: any) {
    this.filters.push({ col, op: "gte", val });
    return this;
  }

  lte(col: string, val: any) {
    this.filters.push({ col, op: "lte", val });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.singleMode = "single";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    return this;
  }

  private async execute(): Promise<ApiResult<any>> {
    try {
      const res = await fetch(`/api/db/${encodeURIComponent(this.table)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: this.method,
          columns: this.columns,
          payload: this.payload,
          filters: this.filters,
          orderBy: this.orderBy,
          limit: this.limitCount,
          singleMode: this.singleMode,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          data: this.method === "select" && this.singleMode === "none" ? [] : null,
          error: { message: json?.error || `HTTP ${res.status}`, status: res.status },
        };
      }
      return { data: json?.data ?? json, error: null };
    } catch (err: any) {
      return {
        data: this.method === "select" && this.singleMode === "none" ? [] : null,
        error: { message: err?.message || "Lỗi kết nối máy chủ" },
      };
    }
  }

  then<TResult1 = ApiResult<any>, TResult2 = never>(
    onfulfilled?: ((value: ApiResult<any>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

type AuthListener = (event: string, session: AuthSession | null) => void;
const authListeners = new Set<AuthListener>();

async function postJson<T = any>(url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return { data: null, error: { message: json?.error || `HTTP ${res.status}`, status: res.status } };
    }
    return { data: json as T, error: null };
  } catch (err: any) {
    return { data: null, error: { message: err?.message || "Lỗi kết nối máy chủ" } };
  }
}

export const api = {
  from(table: string) {
    return new QueryBuilder(table);
  },

  async rpc(fnName: string, args?: Record<string, any>): Promise<ApiResult<any>> {
    return postJson(`/api/rpc/${encodeURIComponent(fnName)}`, args ?? {});
  },

  functions: {
    async invoke(fnName: string, opts?: { body?: unknown }): Promise<ApiResult<any>> {
      return postJson(`/api/${encodeURIComponent(fnName)}`, opts?.body ?? {});
    },
  },

  auth: {
    async getSession(): Promise<{ data: { session: AuthSession | null }; error: ApiError | null }> {
      try {
        const res = await fetch("/api/auth/session");
        const json = await res.json().catch(() => ({ session: null }));
        return { data: { session: json?.session ?? null }, error: null };
      } catch {
        return { data: { session: null }, error: null };
      }
    },

    async getUser(): Promise<{ data: { user: AuthUser | null }; error: ApiError | null }> {
      const { data } = await api.auth.getSession();
      return { data: { user: data.session?.user ?? null }, error: null };
    },

    onAuthStateChange(cb: AuthListener) {
      authListeners.add(cb);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(cb);
            },
          },
        },
      };
    },

    async signInWithPassword(creds: { email: string; password: string }) {
      const res = await postJson<{ session: AuthSession; user: AuthUser }>("/api/auth/login", creds);
      if (!res.error && res.data?.session) {
        authListeners.forEach((cb) => cb("SIGNED_IN", res.data!.session));
      }
      return res;
    },

    async signUp(creds: { email: string; password: string; options?: any }) {
      return postJson<{ session: AuthSession | null; user: AuthUser | null }>("/api/auth/register", creds);
    },

    async setSession(_tokens: { access_token: string; refresh_token: string }) {
      return { data: { session: null }, error: null };
    },

    async signOut() {
      await postJson("/api/auth/logout");
      authListeners.forEach((cb) => cb("SIGNED_OUT", null));
      return { error: null };
    },
  },

  storage: {
    from(bucket: string) {
      return {
        async list(_prefix = "", _opts?: { limit?: number; offset?: number }): Promise<ApiResult<any[]>> {
          return { data: [], error: { message: `Storage (${bucket}) chưa được cấu hình trên server mới.` } };
        },
        async download(_path: string): Promise<ApiResult<Blob>> {
          return { data: null, error: { message: `Storage (${bucket}) chưa được cấu hình trên server mới.` } };
        },
        async upload(path: string, _file: Blob | File, _opts?: any): Promise<ApiResult<{ path: string }>> {
          return { data: { path }, error: { message: `Storage (${bucket}) chưa được cấu hình trên server mới.` } };
        },
        getPublicUrl(path: string) {
          return { data: { publicUrl: `/media/${encodeURIComponent(bucket)}/${path}` } };
        },
      };
    },
  },

  channel(_name: string) {
    const ch = {
      on(_event: string, _filter: any, _cb: (payload: any) => void) {
        return ch;
      },
      subscribe() {
        return ch;
      },
    };
    return ch;
  },

  removeChannel(_channel: any) {
    return Promise.resolve("ok");
  },
};
