import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_AUTH_URL;
const anonKey = process.env.SUPABASE_AUTH_ANON_KEY;

if (!url || !anonKey) {
  throw new Error("SUPABASE_AUTH_URL and SUPABASE_AUTH_ANON_KEY are required.");
}

const supabase = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const email = `ci-${randomUUID()}@example.com`;
const password = `CiOnly-${randomUUID()}-Aa1!`;

const { data: signup, error: signupError } = await supabase.auth.signUp({
  email,
  password,
});

if (signupError) {
  throw new Error(`Supabase Auth signup failed: ${signupError.message}`);
}
if (!signup.user) {
  throw new Error("Supabase Auth signup did not return a user.");
}
if (!signup.session?.access_token) {
  throw new Error(
    "Signup did not return a session. Check that email confirmation is disabled for this Auth configuration.",
  );
}
if (!signup.user.email_confirmed_at) {
  throw new Error("Signup returned a session but the email was not marked confirmed.");
}

const { data: login, error: loginError } = await supabase.auth.signInWithPassword({
  email,
  password,
});

if (loginError) {
  throw new Error(`Password sign-in failed after signup: ${loginError.message}`);
}
if (!login.session?.access_token || login.user?.id !== signup.user.id) {
  throw new Error("Password sign-in did not return the same authenticated user.");
}

console.log("PASS: signup with email autoconfirm returned a session.");
console.log("PASS: the new account was marked email-confirmed.");
console.log("PASS: password sign-in returned a session for the same user.");
