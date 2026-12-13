import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { authenticateWithGoogle } from "../services/auth.service.js";

const PLACEHOLDER_CLIENT_ID = "your_google_client_id";
const PLACEHOLDER_CLIENT_SECRET = "your_google_client_secret";

/**
 * Checks whether valid (non-placeholder) Google OAuth credentials are configured.
 * @returns {boolean} True when Google OAuth client ID, secret, and callback URL are set.
 */
export function isGoogleOAuthConfigured() {
  const clientID = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const callbackURL = process.env.GOOGLE_CALLBACK_URL?.trim();

  return Boolean(
    clientID &&
      clientSecret &&
      callbackURL &&
      clientID !== PLACEHOLDER_CLIENT_ID &&
      clientSecret !== PLACEHOLDER_CLIENT_SECRET
  );
}

/**
 * Registers the Passport Google OAuth 2.0 strategy when credentials are configured.
 * Uses stateless verification so JWT remains the session mechanism.
 * @returns {boolean} True if the strategy was registered.
 */
export function configureGoogleStrategy() {
  if (!isGoogleOAuthConfigured()) {
    return false;
  }

  if (passport._strategy("google")) {
    return true;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID.trim(),
        clientSecret: process.env.GOOGLE_CLIENT_SECRET.trim(),
        callbackURL: process.env.GOOGLE_CALLBACK_URL.trim()
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const authResult = await authenticateWithGoogle(profile);
          return done(null, authResult);
        } catch (error) {
          return done(error, null);
        }
      }
    )
  );

  return true;
}

configureGoogleStrategy();

export default passport;
