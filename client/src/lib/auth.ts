import { createClient } from "@supabase/supabase-js";

/** What the app needs from sign-in. Only the organizer signs in. */
export type Auth = {
  /** The token for the signed-in organizer, or null when nobody is signed in. */
  getAccessToken(): Promise<string | null>;
  /** Returns an error message when the sign-in fails. */
  signIn(email: string, password: string): Promise<{ errorMessage: string | null }>;
  signOut(): Promise<void>;
};

// The browser uses Supabase only to sign in and to get the access token. Every other request
// goes to this app's own server.
export function createSupabaseAuth(supabaseUrl: string, publishableKey: string): Auth {
  const supabase = createClient(supabaseUrl, publishableKey);
  return {
    async getAccessToken() {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { errorMessage: error ? error.message : null };
    },
    async signOut() {
      await supabase.auth.signOut();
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
