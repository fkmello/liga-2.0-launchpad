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


// Existing-account flow: the invitation is pre-bound to one Auth account.
const existingEmail = `manager-existing-${suffix}@example.test`;
const wrongEmail = `manager-wrong-${suffix}@example.test`;
const existingTeams = ["A", "B", "C"].map((serie) => `ci-existing-${serie}-${suffix}`);
const { data: existingCreated, error: existingCreateError } =
  await service.auth.admin.createUser({
    email: existingEmail,
    password,
    email_confirm: true,
  });
if (existingCreateError || !existingCreated.user) {
  throw new Error(`Could not create pre-existing manager account: ${existingCreateError?.message ?? "missing user"}`);
}
const existingUserId = existingCreated.user.id;

const existingRegistration = await functionRequest("create", {
  token: adminLogin.session.access_token,
  body: {
    display_name: "Técnico Conta Existente E2E",
    season: 2027,
    auth_user_id: existingUserId,
    teams: existingTeams.map((cartola_team_id, index) => ({
      team_name: `Equipe Existente E2E ${index + 1}`,
      cartola_team_id,
      serie: ["A", "B", "C"][index],
    })),
  },
});
assert(existingRegistration.code, "Existing-account registration did not return an invite code.");

const { data: wrongSignup, error: wrongSignupError } = await anon.auth.signUp({
  email: wrongEmail,
  password,
});
if (wrongSignupError || !wrongSignup.user?.id || !wrongSignup.session?.access_token) {
  throw new Error(`Could not create wrong-account test user: ${wrongSignupError?.message ?? "missing user/session"}`);
}

const wrongResponse = await fetch(
  `${apiUrl}/functions/v1/manager-registration?action=redeem`,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: `Bearer ${wrongSignup.session.access_token}`,
    },
    body: JSON.stringify({ code: existingRegistration.code }),
  },
);
const wrongPayload = await wrongResponse.json();
assert(wrongResponse.status === 403, `Wrong account redemption should return 403, got ${wrongResponse.status}: ${JSON.stringify(wrongPayload)}`);
assert(
  String(wrongPayload.error || "").includes("outra conta"),
  "Wrong-account redemption did not return the expected account-mismatch message.",
);

const [{ data: inviteAfterWrongAttempt, error: inviteAfterWrongError },
  { data: managerAfterWrongAttempt, error: managerAfterWrongError },
  { data: wrongUserTeams, error: wrongUserTeamsError }] = await Promise.all([
  service.from("league_manager_invites").select("used_at, used_by").eq("id", existingRegistration.invite_id).single(),
  service.from("league_managers").select("auth_user_id").eq("id", existingRegistration.manager_id).single(),
  service.from("user_teams").select("id_cartola").eq("user_id", wrongSignup.user.id).in("id_cartola", existingTeams),
]);
for (const error of [inviteAfterWrongError, managerAfterWrongError, wrongUserTeamsError]) {
  if (error) throw error;
}
assert(!inviteAfterWrongAttempt?.used_at && !inviteAfterWrongAttempt?.used_by, "Wrong account attempt consumed the invitation.");
assert(managerAfterWrongAttempt?.auth_user_id === existingUserId, "Wrong account attempt changed the permanent manager link.");
assert(wrongUserTeams?.length === 0, "Wrong account attempt created team links.");

const { data: existingLogin, error: existingLoginError } =
  await anon.auth.signInWithPassword({ email: existingEmail, password });
if (existingLoginError || !existingLogin.session?.access_token) {
  throw new Error(`Pre-existing manager login failed: ${existingLoginError?.message ?? "missing session"}`);
}
const existingRedeemed = await functionRequest("redeem", {
  token: existingLogin.session.access_token,
  body: { code: existingRegistration.code },
});
assert(existingRedeemed.success === true, "Correct pre-existing account could not redeem its invitation.");
assert(existingRedeemed.team_count === 3, "Existing-account redemption did not report all three teams.");

const [{ data: existingManager, error: existingManagerError },
  { data: existingSeason, error: existingSeasonError },
  { data: existingInvite, error: existingInviteError },
  { data: existingLinkedTeams, error: existingLinkedTeamsError }] = await Promise.all([
  service.from("league_managers").select("auth_user_id").eq("id", existingRegistration.manager_id).single(),
  service.from("league_manager_seasons").select("status").eq("id", existingRegistration.manager_season_id).single(),
  service.from("league_manager_invites").select("used_at, used_by").eq("id", existingRegistration.invite_id).single(),
  service.from("user_teams").select("id_cartola, serie, league").eq("user_id", existingUserId).in("id_cartola", existingTeams),
]);
for (const error of [existingManagerError, existingSeasonError, existingInviteError, existingLinkedTeamsError]) {
  if (error) throw error;
}
assert(existingManager?.auth_user_id === existingUserId, "Existing manager permanent link changed after correct redemption.");
assert(existingSeason?.status === "registered", "Existing-account season was not marked registered.");
assert(existingInvite?.used_at && existingInvite?.used_by === existingUserId, "Existing-account invite was not consumed by the intended account.");
assert(existingLinkedTeams?.length === 3, "Existing account did not receive all three teams.");
assert(existingLinkedTeams.every((team) => team.league === "brasileirao"), "Existing-account teams were linked to the wrong league.");
assert(new Set(existingLinkedTeams.map((team) => team.serie)).size === 3, "Existing-account A/B/C series were not preserved.");

console.log("PASS: existing-account prebinding, wrong-account 403 rejection without side effects, and successful redemption by the intended account.");

// Exercise invite renewal and revocation through the real administrative Edge Function.
const lifecycleTeams = [`ci-lifecycle-${suffix}`];
const lifecycleCreated = await functionRequest("create", {
  token: adminLogin.session.access_token,
  body: {
    display_name: "Técnico Ciclo Convite E2E",
    season: 2027,
    auth_user_id: null,
    teams: lifecycleTeams.map((cartola_team_id) => ({
      team_name: "Equipe Ciclo E2E",
      cartola_team_id,
      serie: "A",
    })),
  },
});
assert(lifecycleCreated.code && lifecycleCreated.manager_season_id, "Lifecycle test registration was not created.");

const { data: beforeRenewalInvites, error: beforeRenewalError } = await service
  .from("league_manager_invites")
  .select("id, code_hash, superseded_at, revoked_at, used_at")
  .eq("manager_season_id", lifecycleCreated.manager_season_id);
if (beforeRenewalError) throw beforeRenewalError;
assert(beforeRenewalInvites?.length === 1, "New registration should have exactly one invitation before renewal.");
const originalInviteId = beforeRenewalInvites[0].id;

const renewed = await functionRequest("renew", {
  token: adminLogin.session.access_token,
  body: { manager_season_id: lifecycleCreated.manager_season_id },
});
assert(renewed.code, "Renew action did not return a new one-time code.");
const [{ data: oldValidation }, { data: newValidation }, { data: afterRenewalInvites, error: afterRenewalError }] = await Promise.all([
  anon.functions.invoke("manager-registration?action=validate", { body: { code: lifecycleCreated.code } }),
  anon.functions.invoke("manager-registration?action=validate", { body: { code: renewed.code } }),
  service.from("league_manager_invites")
    .select("id, superseded_at, revoked_at, used_at")
    .eq("manager_season_id", lifecycleCreated.manager_season_id),
]);
if (afterRenewalError) throw afterRenewalError;
assert(oldValidation?.valid === false, "Original invitation remained valid after renewal.");
assert(newValidation?.valid === true, "Renewed invitation did not validate.");
assert(afterRenewalInvites?.length === 2, "Renewal did not preserve both invitation records.");
const supersededInvite = afterRenewalInvites.find((invite) => invite.id === originalInviteId);
const currentInvite = afterRenewalInvites.find((invite) => invite.id !== originalInviteId);
assert(supersededInvite?.superseded_at, "Original invitation was not marked superseded.");
assert(currentInvite && !currentInvite.superseded_at && !currentInvite.revoked_at && !currentInvite.used_at, "Renewed invitation is not in the expected pending state.");

await functionRequest("revoke", {
  token: adminLogin.session.access_token,
  body: { invite_id: currentInvite.id },
});
const [{ data: revokedValidation }, { data: afterRevocation, error: afterRevocationError }] = await Promise.all([
  anon.functions.invoke("manager-registration?action=validate", { body: { code: renewed.code } }),
  service.from("league_manager_invites")
    .select("revoked_at, used_at, superseded_at")
    .eq("id", currentInvite.id)
    .single(),
]);
if (afterRevocationError) throw afterRevocationError;
assert(revokedValidation?.valid === false, "Revoked invitation still validates as usable.");
assert(afterRevocation?.revoked_at && !afterRevocation?.used_at, "Revocation did not preserve the expected invite state.");

console.log("PASS: Edge Function renewal invalidates the previous code, preserves invite history, and revocation blocks the renewed code.");



// Concurrent redemption: two authenticated accounts race for the same unbound invite.
// Exactly one transaction may claim the manager and link the teams.
const concurrentTeams = ["ci-concurrent-A-" + suffix, "ci-concurrent-B-" + suffix];
const concurrentCreated = await functionRequest("create", {
  token: adminLogin.session.access_token,
  body: {
    display_name: "Técnico Resgate Simultâneo E2E",
    season: 2027,
    auth_user_id: null,
    teams: concurrentTeams.map((cartola_team_id, index) => ({
      team_name: "Equipe Concorrente E2E " + (index + 1),
      cartola_team_id,
      serie: index === 0 ? "A" : "B",
    })),
  },
});
assert(concurrentCreated.code, "Concurrent-redemption registration did not return an invite code.");

const concurrentEmails = ["manager-race-one-" + suffix + "@example.test", "manager-race-two-" + suffix + "@example.test"];
const concurrentUsers = await Promise.all(concurrentEmails.map(async (email) => {
  const { data, error } = await anon.auth.signUp({ email, password });
  if (error || !data.user?.id || !data.session?.access_token) {
    throw new Error("Could not create concurrent redemption account: " + (error?.message ?? "missing user/session"));
  }
  return { id: data.user.id, token: data.session.access_token };
}));

const concurrentResponses = await Promise.all(concurrentUsers.map(async (user) => {
  const response = await fetch(apiUrl + "/functions/v1/manager-registration?action=redeem", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: "Bearer " + user.token,
    },
    body: JSON.stringify({ code: concurrentCreated.code }),
  });
  return { userId: user.id, status: response.status, payload: await response.json() };
}));
const winners = concurrentResponses.filter((result) => result.status === 200 && result.payload?.success === true);
const losers = concurrentResponses.filter((result) => result.status !== 200);
assert(winners.length === 1, "Exactly one concurrent redemption must succeed; got " + winners.length + ": " + JSON.stringify(concurrentResponses));
assert(losers.length === 1, "Exactly one concurrent redemption must be rejected: " + JSON.stringify(concurrentResponses));
const winnerId = winners[0].userId;
const loserId = losers[0].userId;

const [{ data: concurrentManager, error: concurrentManagerError },
  { data: concurrentSeason, error: concurrentSeasonError },
  { data: concurrentInvite, error: concurrentInviteError },
  { data: winnerTeams, error: winnerTeamsError },
  { data: loserTeams, error: loserTeamsError }] = await Promise.all([
  service.from("league_managers").select("auth_user_id").eq("id", concurrentCreated.manager_id).single(),
  service.from("league_manager_seasons").select("status").eq("id", concurrentCreated.manager_season_id).single(),
  service.from("league_manager_invites").select("used_at, used_by").eq("id", concurrentCreated.invite_id).single(),
  service.from("user_teams").select("id_cartola, serie, league").eq("user_id", winnerId).in("id_cartola", concurrentTeams),
  service.from("user_teams").select("id_cartola").eq("user_id", loserId).in("id_cartola", concurrentTeams),
]);
for (const error of [concurrentManagerError, concurrentSeasonError, concurrentInviteError, winnerTeamsError, loserTeamsError]) {
  if (error) throw error;
}
assert(concurrentManager?.auth_user_id === winnerId, "Concurrent redemption did not permanently link the winning account.");
assert(concurrentSeason?.status === "registered", "Concurrent redemption did not register the season exactly once.");
assert(concurrentInvite?.used_at && concurrentInvite?.used_by === winnerId, "Concurrent redemption invite was not consumed by the winning account.");
assert(winnerTeams?.length === concurrentTeams.length, "Winning account did not receive every team.");
assert(winnerTeams.every((team) => team.league === "brasileirao"), "Concurrent redemption linked a team to the wrong league.");
assert(loserTeams?.length === 0, "Losing account received teams from the same concurrent invitation.");
console.log("PASS: concurrent redemption race allows exactly one account to claim the invite and prevents side effects for the losing account.");

console.log("PASS: local Auth signup, manager-registration admin create, public validate, authenticated redeem, profile sync, invite consumption and all three team links.");
