async function request(path, options = {}) {
  try {
    const response = await fetch(path, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return { data: null, error: { message: payload.error || "İstek tamamlanamadı." } };
    return { data: payload, error: null };
  } catch {
    return { data: null, error: { message: "Yerel sunucuya ulaşılamadı. Sunucunun açık olduğundan emin ol." } };
  }
}

class LocalQuery {
  constructor(table) {
    this.table = table;
    this.method = "GET";
    this.payload = undefined;
    this.filters = {};
    this.columns = "*";
    this.orderBy = "";
  }

  select(columns = "*") { this.columns = columns; return this; }
  order(column, options = {}) { this.orderBy = `${column}:${options.ascending === false ? "desc" : "asc"}`; return this; }
  eq(column, value) { this.filters[column] = value; return this; }
  maybeSingle() {
    return this.execute().then(result => ({
      ...result,
      data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data
    }));
  }
  insert(payload) { this.method = "POST"; this.payload = payload; return this; }
  update(payload) { this.method = "PATCH"; this.payload = payload; return this; }
  delete() { this.method = "DELETE"; return this; }

  async execute() {
    const params = new URLSearchParams();
    if (this.method === "GET") params.set("select", this.columns);
    if (this.orderBy) params.set("order", this.orderBy);
    if (Object.keys(this.filters).length) params.set("eq", JSON.stringify(this.filters));
    const suffix = params.size ? `?${params}` : "";
    return request(`/api/data/${encodeURIComponent(this.table)}${suffix}`, {
      method: this.method,
      ...(this.payload === undefined ? {} : { body: JSON.stringify(this.payload) })
    });
  }

  then(resolve, reject) { return this.execute().then(resolve, reject); }
}

export function createClient() {
  return {
    from(table) { return new LocalQuery(table); },
    auth: {
      async getSession() {
        const result = await request("/api/auth/session");
        return { data: { session: result.data?.session || null }, error: result.error };
      },
      async signInWithPassword(credentials) {
        const result = await request("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
        return { data: { user: result.data?.user || null }, error: result.error };
      },
      async signOut() {
        const result = await request("/api/auth/logout", { method: "POST", body: "{}" });
        return { data: null, error: result.error };
      },
      async setupStatus() { return request("/api/setup/status"); },
      async createFirstAdmin(details) { return request("/api/setup", { method: "POST", body: JSON.stringify(details) }); },
      async validateInvite(token) {
        return request(`/api/invitations/validate?token=${encodeURIComponent(token)}`);
      },
      async acceptInvite(details) {
        return request("/api/invitations/accept", { method: "POST", body: JSON.stringify(details) });
      }
    },
    async manageMember(body) {
      return request("/api/manage-members", { method: "POST", body: JSON.stringify(body || {}) });
    }
  };
}
