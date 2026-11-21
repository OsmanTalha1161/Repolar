import { withSupabase } from "npm:@supabase/server@1";

const localOrigin = (origin: string) =>
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

const handler = withSupabase({ auth: "user" }, async (request, ctx) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Yalnızca POST isteği kabul edilir." }, { status: 405 });
  }

  const actorId = ctx.userClaims?.id;
  if (!actorId) return Response.json({ error: "Oturum bulunamadı." }, { status: 401 });

  const actorResult = await ctx.supabase
    .from("profiles")
    .select("role")
    .eq("id", actorId)
    .maybeSingle();

  if (actorResult.error || actorResult.data?.role !== "admin") {
    return Response.json({ error: "Bu işlem için ana kaptan yetkisi gerekir." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "İstek içeriği okunamadı." }, { status: 400 });
  }

  const action = String(body.action || "");
  const adminClient = ctx.supabaseAdmin;

  if (action === "invite") {
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim() || null;
    const role = String(body.role || "");
    const departmentId = String(body.department_id || "");
    const redirectTo = String(body.redirect_to || "");

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName || !departmentId) {
      return Response.json({ error: "Ad, geçerli e-posta ve departman gerekli." }, { status: 400 });
    }
    if (!["member", "captain"].includes(role)) {
      return Response.json({ error: "Yalnızca üye veya yan kaptan davet edilebilir." }, { status: 400 });
    }

    let redirect: URL;
    try {
      redirect = new URL(redirectTo);
    } catch {
      return Response.json({ error: "Davet dönüş adresi geçersiz." }, { status: 400 });
    }
    if (redirect.protocol !== "http:" ||
        !["localhost", "127.0.0.1"].includes(redirect.hostname) ||
        !redirect.pathname.endsWith("/public/pages/set-password.html")) {
      return Response.json({ error: "Davet yalnızca yerel portal adresine yönlendirilebilir." }, { status: 400 });
    }

    const department = await ctx.supabase.from("departments").select("id").eq("id", departmentId).maybeSingle();
    if (department.error) {
      console.error("Department validation failed:", department.error);
      return Response.json({ error: "Departman bilgisi okunamadı. Sayfayı yenileyip tekrar dene." }, { status: 500 });
    }
    if (!department.data) {
      return Response.json({ error: "Seçilen departman bulunamadı. Sayfayı yenileyip tekrar seç." }, { status: 400 });
    }

    const invite = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName, username },
      redirectTo: redirect.toString()
    });
    if (invite.error || !invite.data.user) {
      return Response.json({ error: invite.error?.message || "Davet oluşturulamadı." }, { status: 400 });
    }

    const update = await adminClient.from("profiles")
      .update({ full_name: fullName, username, role, department_id: departmentId })
      .eq("id", invite.data.user.id);
    if (update.error) {
      return Response.json({ error: "Davet oluşturuldu ancak profil tamamlanamadı: " + update.error.message }, { status: 500 });
    }
    return Response.json({ ok: true });
  }

  if (action === "update") {
    const id = String(body.id || "");
    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim() || null;
    const role = String(body.role || "");
    const departmentId = String(body.department_id || "");
    if (!id || !fullName || !departmentId || !["member", "captain"].includes(role)) {
      return Response.json({ error: "Üye bilgileri eksik veya geçersiz." }, { status: 400 });
    }
    const target = await adminClient.from("profiles").select("id,role").eq("id", id).maybeSingle();
    if (target.error || !target.data || target.data.role === "admin") {
      return Response.json({ error: "Bu hesap düzenlenemez." }, { status: 403 });
    }
    const update = await adminClient.from("profiles")
      .update({ full_name: fullName, username, role, department_id: departmentId })
      .eq("id", id);
    if (update.error) return Response.json({ error: update.error.message }, { status: 400 });
    return Response.json({ ok: true });
  }

  if (action === "delete") {
    const id = String(body.id || "");
    if (!id || id === actorId) return Response.json({ error: "Bu hesap silinemez." }, { status: 400 });
    const target = await adminClient.from("profiles").select("role").eq("id", id).maybeSingle();
    if (target.error || !target.data || target.data.role === "admin") {
      return Response.json({ error: "Bu hesap silinemez." }, { status: 403 });
    }
    const removal = await adminClient.auth.admin.deleteUser(id);
    if (removal.error) return Response.json({ error: removal.error.message }, { status: 400 });
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Bilinmeyen işlem." }, { status: 400 });
});

Deno.serve(async (request) => {
  const origin = request.headers.get("origin") || "";
  const headers = new Headers({
    "Access-Control-Allow-Origin": localOrigin(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  });

  if (request.method === "OPTIONS") return new Response("ok", { headers });
  try {
    const response = await handler(request);
    response.headers.forEach((value, key) => headers.set(key, value));
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Beklenmeyen sunucu hatası." }, { status: 500, headers });
  }
});
