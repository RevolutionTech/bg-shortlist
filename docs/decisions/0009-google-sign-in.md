# 0009: Google sign-in

Status: accepted

## Context

The organizer signed in with an email and a password. The app shares one Supabase project with where-to-play, where the public signs in with Google. So any Google user can get a valid token of the project.

## Decision

- **The organizer signs in with Google.** Google protects the account better than a password that this project stores.
- **PKCE flow.** Google sends the person back to `/sign-in` with a one-time code. No token is in the address.
- **Google asks which account to use** (`prompt=select_account`). Without it, Google can pick the same wrong account again.
- **The password form shows only when `VITE_ENABLE_PASSWORD_SIGN_IN` is `true`.** Local Supabase has no Google sign-in. Production sets it only until Google sign-in is confirmed (see [deployment.md](../deployment.md)).
- **An account that is not the organizer is signed out.** Before an organizer page loads, the app asks `/api/me`. On a 401 it removes the session, then shows a message on `/sign-in`. The order prevents a loop: `/sign-in` sends a person with a session to `/`. Other failures do not sign out.
- **Sign-out has the scope `local`.** The default ends all sessions of the user, also in where-to-play.
- **No CAPTCHA and no passkeys.** Those settings apply to the whole shared project, so they need coordination with where-to-play.

## Consequences

- The server still decides who has access (see [0003](0003-access-model.md)). The browser only explains a rejection.
- The server also answers 401 when it cannot load the public keys of Supabase. If this happens while a page loads, the organizer is signed out with the message of no access and must sign in again.
