import { createClient, isAuthImplicitGrantRedirectError } from "@supabase/supabase-js";

/** Why a redirect back from Google did not sign anybody in. */
export type SignInProblem = "no_access" | "sign_in_failed";

/** What the app needs from sign-in. Only the organizer signs in. */
export type Auth = {
  /** The token for the signed-in organizer, or null when nobody is signed in. */
  getAccessToken(): Promise<string | null>;
  /** Returns an error message when the sign-in fails. */
  signIn(email: string, password: string): Promise<{ errorMessage: string | null }>;
  /** Leaves the app for Google. Returns an error message when it cannot start. */
  signInWithGoogle(): Promise<{ errorMessage: string | null }>;
  /** The problem of the redirect that loaded this page. It is given only once. */
  takeRedirectProblem(): Promise<SignInProblem | null>;
  signOut(): Promise<void>;
};

// The browser uses Supabase only to sign in and to get the access token. Every other request
// goes to this app's own server.
export function createSupabaseAuth(supabaseUrl: string, publishableKey: string): Auth {
  const supabase = createClient(supabaseUrl, publishableKey, { auth: { flowType: "pkce" } });
  let isRedirectProblemTaken = false;
  return {
    async getAccessToken() {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { errorMessage: error ? error.message : null };
    },
    async signInWithGoogle() {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/sign-in`,
          // Without this, Google can pick the same wrong account again with no way to change it.
          queryParams: { prompt: "select_account" },
        },
      });
      return { errorMessage: error ? error.message : null };
    },
    async takeRedirectProblem() {
      // The client started to read the address when it was created. This waits for that result,
      // which stays the same for the life of the page.
      const { error } = await supabase.auth.initialize();
      if (!error || isRedirectProblemTaken) return null;
      isRedirectProblemTaken = true;
      const isSignUpOff =
        isAuthImplicitGrantRedirectError(error) && error.details?.code === "signup_disabled";
      return isSignUpOff ? "no_access" : "sign_in_failed";
    },
    async signOut() {
      // The default ends all sessions of the user, also the sessions in where-to-play.
      await supabase.auth.signOut({ scope: "local" });
    },
  };
}

export function createAuthFromEnvironment(): Auth {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    throw new Error(
      "VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY is not set. Copy client/.env.example to client/.env.",
    );
  }
  return createSupabaseAuth(supabaseUrl, publishableKey);
}
