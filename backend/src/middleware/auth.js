import { Session } from "../models/session.model.js";
import { User } from "../models/user.model.js";
import { config } from "../config.js";
import { hashToken, randomToken } from "../utils/tokens.js";

export async function createSession(user) {
    const token = randomToken();
    await Session.create({
        tokenHash: hashToken(token),
        userId: user._id,
        expiresAt: new Date(Date.now() + config.sessionDays * 86400000)
    });
    return token;
}

export async function findUserByToken(token) {
    if (typeof token !== "string" || !token) return null;
    const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } }).lean();
    return session ? User.findById(session.userId) : null;
}

export const readToken = (req) => (req.headers.authorization || "").replace(/^Bearer\s+/i, "");

export async function requireAuth(req, res, next) {
    const user = await findUserByToken(readToken(req));
    if (!user) return res.status(401).json({ message: "Your session has expired. Please sign in again." });
    req.user = user;
    next();
}
