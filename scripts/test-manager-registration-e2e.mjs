import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const serviceRoleKey = process.env.SERVICE_ROLE_KEY;

if (!apiUrl || !anonKey || !serviceRoleKey) {
  throw new Error("Local Supabase API_URL, ANON_KEY and SERVICE_ROLE_KEY are required.");
}

const anon = createClient(apiUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const service = createClient(apiUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const suffix = randomUUID();
const password = `Test-${randomUUID()}-Aa9!`;
const adminEmail = `manager-admin-${suffix}@example.test`;
const managerEmail = `manager-new-${suffix}@example.test`;
const teamIds = ["A", "B", "C"].map((serie) => `ci-manager-${serie}-${suffix}`);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function functionRequest(action, { token, body } = {}) {
  const headers = {
    "Content-Type": "application/json",
    apikey: anonKey,
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(
    `${apiUrl}/functions/v1/manager-registration?action=${action}`,
    {
      method: "POST",
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(`manager-registration ${action} failed (${response.status}): ${JSON.stringify(payload)}`);
  }
  return payload;
}

// Create a temporary administrator in the disposable local Auth database.
const { data: adminCreated, error: adminCreateError } =
  await service.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
  });
if (adminCreateError || !adminCreated.user) {
  throw new Error(`Could not create local admin: ${adminCreateError?.message ?? "missing user"}`);
}
const adminId = adminCreated.user.id;

const { error: roleError } = await service.from("user_roles").insert({
  user_id: adminId,
  role: "admin",
});
if (roleError) throw new Error(`Could not grant local admin role: ${roleError.message}`);

const { data: adminLogin, error: adminLoginError } =
  await anon.auth.signInWithPassword({ email: adminEmail, password });
if (adminLoginError || !adminLogin.session?.access_token) {
  throw new Error(`Local admin login failed: ${adminLoginError?.message ?? "missing session"}`);
}

// Exercise the real Edge Function admin-create and public-validate paths.
const created = await functionRequest("create", {
  token: adminLogin.session.access_token,
  body: {
    display_name: "Técnico E2E",
    season: 2027,
    auth_user_id: null,
    teams: teamIds.map((cartola_team_id, index) => ({
      team_name: `Equipe E2E ${index + 1}`,
      cartola_team_id,
      serie: ["A", "B", "C"][index],
    })),
  },
});
assert(created.code, "Admin create did not return the one-time invite code.");
assert(created.manager_season_id, "Admin create did not return manager_season_id.");

const validation = await functionRequest("validate", {
  body: { code: created.code },
});
assert(validation.valid === true, "Public invite validation did not accept the newly created invite.");

// Exercise the real signup path used by Join2027 with email confirmation disabled.
const { data: signup, error: signupError } = await anon.auth.signUp({
  email: managerEmail,
  password,
});
if (signupError || !signup.user?.id || !signup.session?.access_token) {
  throw new Error(`New manager signup did not return a usable session: ${signupError?.message ?? "missing user/session"}`);
}

// The existing Auth trigger must create the required profile before redemption.
const { data: profileBefore, error: profileBeforeError } = await service
  .from("profiles")
  .select("user_id")
  .eq("user_id", signup.user.id)
  .maybeSingle();
if (profileBeforeError) throw profileBeforeError;
assert(profileBefore?.user_id === signup.user.id, "Auth signup did not create the profile required by redemption.");

const redeemed = await functionRequest("redeem", {
  token: signup.session.access_token,
  body: { code: created.code },
});
assert(redeemed.success === true, "Authenticated redemption did not succeed.");
assert(redeemed.team_count === 3, "Redemption did not report all three teams.");

const [{ data: manager, error: managerError }, { data: season, error: seasonError },
  { data: teams, error: teamsError }, { data: invite, error: inviteError },
  { data: profile, error: profileError }] = await Promise.all([
  service.from("league_managers").select("auth_user_id, display_name").eq("id", created.manager_id).single(),
  service.from("league_manager_seasons").select("status").eq("id", created.manager_season_id).single(),
  service.from("user_teams").select("id_cartola, serie, league").eq("user_id", signup.user.id).in("id_cartola", teamIds),
  service.from("league_manager_invites").select("used_at, used_by").eq("id", created.invite_id).single(),
  service.from("profiles").select("cartoleiro_name, team_name").eq("user_id", signup.user.id).single(),
]);
for (const error of [managerError, seasonError, teamsError, inviteError, profileError]) {
  if (error) throw error;
}

assert(manager?.auth_user_id === signup.user.id, "Manager was not permanently linked to the new Auth account.");
assert(manager?.display_name === "Técnico E2E", "Manager display name was not preserved.");
assert(season?.status === "registered", "Season registration was not marked registered.");
assert(invite?.used_at && invite?.used_by === signup.user.id, "Invite was not marked used by the new account.");
assert(teams?.length === 3, "Not all three teams were linked.");
assert(teams.every((team) => team.league === "brasileirao"), "A team was linked to the wrong league.");
assert(new Set(teams.map((team) => team.serie)).size === 3, "A/B/C series were not preserved.");
assert(profile?.cartoleiro_name === "Técnico E2E", "Profile cartoleiro_name was not synchronized.");

console.log("PASS: local Auth signup, manager-registration admin create, public validate, authenticated redeem, profile sync, invite consumption and all three team links.");
