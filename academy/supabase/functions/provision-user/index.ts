// Griffin Academy: provision-user
// Creates (or enrolls an existing) user with the service role, after checking that the
// caller is allowed to: super admins may create admins and students in any tenant;
// tenant admins may create students only in their own tenant.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // who is calling
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "Not signed in" }, 401);
  const { data: caller } = await admin.from("profiles")
    .select("id, role, tenant_id, status").eq("id", userData.user.id).single();
  if (!caller || caller.status !== "active" || !["admin", "super_admin"].includes(caller.role)) {
    return json({ error: "Administrator access required" }, 403);
  }
  const isSuper = caller.role === "super_admin";

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = body.password ? String(body.password) : "";
  const role = body.role === "admin" ? "admin" : "student";
  const first_name = body.first_name ? String(body.first_name).trim() : null;
  const last_name = body.last_name ? String(body.last_name).trim() : null;
  const unique_identifier = body.unique_identifier ? String(body.unique_identifier).trim() : null;
  let tenantIds = Array.isArray(body.tenant_ids) ? body.tenant_ids.map(String) : [];

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "A valid email is required" }, 400);

  if (role === "admin") {
    if (!isSuper) return json({ error: "Only a super admin can provision admins" }, 403);
    if (tenantIds.length !== 1) return json({ error: "Choose exactly one organization for an admin" }, 400);
  } else {
    if (!isSuper) tenantIds = [caller.tenant_id];  // tenant admins enroll only into their tenant
    if (tenantIds.length === 0) return json({ error: "Choose at least one organization" }, 400);
  }

  const { data: tenants } = await admin.from("tenants").select("id").in("id", tenantIds);
  if (!tenants || tenants.length !== tenantIds.length) return json({ error: "Unknown organization" }, 400);

  // existing user? enroll them instead of failing (one person, many organizations)
  const { data: existing } = await admin.from("profiles").select("id, role").eq("email", email).maybeSingle();
  let userId: string;
  let created = false;
  if (existing) {
    if (role === "admin" || existing.role !== "student") {
      return json({ error: "That email already has an account" }, 409);
    }
    // an organization admin may not pull in someone who already belongs to other organizations
    if (!isSuper) {
      const { data: memberships } = await admin.from("student_tenants").select("tenant_id").eq("user_id", existing.id);
      if ((memberships ?? []).some((m) => m.tenant_id !== caller.tenant_id)) {
        return json({ error: "That person already has an account with another organization. Contact Griffin Consulting to add them." }, 409);
      }
    }
    userId = existing.id;
  } else {
    if (password.length < 10) return json({ error: "Password must be at least 10 characters" }, 400);
    const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { first_name, last_name },
    });
    if (createErr || !newUser.user) return json({ error: createErr?.message ?? "Could not create user" }, 400);
    userId = newUser.user.id;
    created = true;
    const { error: profErr } = await admin.from("profiles").insert({
      id: userId, email, role, first_name, last_name, unique_identifier,
      tenant_id: role === "admin" ? tenantIds[0] : null, status: "active",
    });
    if (profErr) {
      await admin.auth.admin.deleteUser(userId);
      return json({ error: profErr.message }, 400);
    }
  }

  if (role === "student") {
    const rows = tenantIds.map((tenant_id) => ({ user_id: userId, tenant_id }));
    const { error: stErr } = await admin.from("student_tenants").upsert(rows, { ignoreDuplicates: true });
    if (stErr) return json({ error: stErr.message }, 400);
  }

  return json({ ok: true, user_id: userId, created, enrolled_existing: !created });
});
