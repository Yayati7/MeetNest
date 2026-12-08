import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { User } from "../models/user.model.js";
import { OneTimeCode } from "../models/oneTimeCode.model.js";
import { createSession } from "../middleware/auth.js";
import { findByUsername, publicUser } from "./user.controller.js";
import { hashToken, randomToken } from "../utils/tokens.js";

const COOKIE = "google_oauth_state";
const COOKIE_PATH = "/api/v1/users/google/callback";
const client = () => new OAuth2Client(config.googleClientId, config.googleClientSecret, config.googleRedirectUri);
const back = (res, query) => res.redirect(`${config.frontendUrl}/auth${query}`);

export const googleStart = (req, res) => {
    if (!config.googleClientId || !config.googleClientSecret) return back(res, "?error=google_not_configured");

    // The nonce ties the final code exchange to the browser tab that started sign-in.
    const nonce = typeof req.query.nonce === "string" && /^[a-f0-9]{16,64}$/.test(req.query.nonce) ? req.query.nonce : "";
    const state = randomToken();
    res.cookie(COOKIE, `${state}.${nonce}`, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.googleRedirectUri.startsWith("https://"),
        maxAge: 10 * 60 * 1000,
        path: COOKIE_PATH
    });
    res.redirect(client().generateAuthUrl({ scope: ["openid", "email", "profile"], state, prompt: "select_account" }));
};

const issueCode = async (fields) => {
    const code = randomToken();
    await OneTimeCode.create({ ...fields, codeHash: hashToken(code), expiresAt: new Date(Date.now() + 5 * 60 * 1000) });
    return code;
};

/**
 * Decide which account a verified Google identity belongs to. An existing password
 * account is never linked automatically: its username was never verified, so someone
 * else could have registered it with this email address.
 */
export async function resolveGoogleUser(profile) {
    const linked = await User.findOne({ googleId: profile.sub });
    if (linked) return { user: linked };

    const email = profile.email.toLowerCase();
    const existing = await User.findOne({ email }) || await findByUsername(email, "+password");
    if (existing) {
        const account = await User.findById(existing._id).select("+password");
        if (account.password) return { linkRequired: account };
        if (account.googleId) return { conflict: true };
        account.googleId = profile.sub;
        await account.save();
        return { user: account };
    }
    return { user: await User.create({ username: email, email, name: profile.name || email, googleId: profile.sub }) };
}

export const googleCallback = async (req, res) => {
    const raw = req.headers.cookie?.split(";").map(p => p.trim()).find(p => p.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    const [state, nonce] = (raw || "").split(".");

    if (req.query.error) return back(res, "?error=google_cancelled");
    if (typeof req.query.code !== "string" || !state || req.query.state !== state) return back(res, "?error=google_state_invalid");

    try {
        const oauth = client();
        const { tokens } = await oauth.getToken(req.query.code);
        // Verifies signature, issuer, expiry and audience.
        const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.googleClientId });
        const profile = ticket.getPayload();
        if (!profile.email || profile.email_verified !== true) return back(res, "?error=google_email_unverified");

        const result = await resolveGoogleUser(profile);
        if (result.conflict) return back(res, "?error=google_conflict");
        if (result.linkRequired) {
            const link = await issueCode({ type: "link", userId: result.linkRequired._id, googleId: profile.sub, email: profile.email.toLowerCase() });
            return back(res, `?error=google_link_required#link=${link}&username=${encodeURIComponent(result.linkRequired.username)}`);
        }
        return back(res, `#code=${await issueCode({ type: "exchange", userId: result.user._id, nonce })}`);
    } catch (error) {
        console.error("Google sign-in failed:", error.message);
        return back(res, "?error=google_failed");
    }
};

export const googleExchange = async (req, res) => {
    const { code, nonce } = req.body || {};
    const record = typeof code === "string" && typeof nonce === "string" && nonce
        ? await OneTimeCode.findOneAndDelete({ codeHash: hashToken(code), type: "exchange", nonce, expiresAt: { $gt: new Date() } })
        : null;
    const user = record && await User.findById(record.userId);
    if (!user) return res.status(401).json({ message: "That Google sign-in link expired. Please try again." });
    res.json({ token: await createSession(user), user: publicUser(user) });
};
