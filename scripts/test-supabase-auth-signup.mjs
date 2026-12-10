import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const url = process.env.API_URL;
const anonKey = process.env.ANON_KEY;

if (!url || !anonKey) {
  throw new Error("Local Supabase API_URL/ANON_KEY were not exported by supabase status.");
}

const email = `manager-registration-${randomUUID()}@example.test`;
const password = `Test-${randomUUID()}-Aa9!`;
const supabase = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data, error } = await supabase.auth.signUp({ email, password });
if (error) {
  throw new Error(`signUp failed: ${error.message}`);
}
if (!data.user?.id) {
  throw new Error("signUp did not return a user.");
}
if (!data.session?.access_token) {
  throw new Error("signUp returned no session/access token while email confirmation is disabled.");
}

const { data: userData, error: userError } = await supabase.auth.getUser(data.session.access_token);
if (userError || userData.user?.id !== data.user.id) {
  throw new Error(`The returned session could not authenticate its new user: ${userError?.message ?? "user mismatch"}`);
}

const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
if (loginError || loginData.user?.id !== data.user.id || !loginData.session?.access_token) {
  throw new Error(`Password sign-in failed after signup: ${loginError?.message ?? "session/user mismatch"}`);
}

await supabase.auth.signOut();
console.log("PASS: signUp returned an authenticated session; getUser and signInWithPassword succeeded in isolated local Supabase Auth.");
