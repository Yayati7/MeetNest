import bcrypt from "bcrypt";
import { User } from "../models/user.model.js";
import { Meeting } from "../models/meeting.model.js";
import { Message } from "../models/message.model.js";
import { Session } from "../models/session.model.js";
import { OneTimeCode } from "../models/oneTimeCode.model.js";
import { createSession, readToken } from "../middleware/auth.js";
import { hashToken } from "../utils/tokens.js";
import { normalizeRoomCode } from "../utils/roomCode.js";

// Compared against when the account does not exist, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync("meetnest-placeholder-password", 10);
const BAD_LOGIN = "Incorrect username or password. If you signed up with Google, use “Continue with Google”.";
const CASE_INSENSITIVE = { locale: "en", strength: 2 };

export const publicUser = (user) => ({ username: user.username, name: user.name || user.username });

// Exact match first; otherwise a case-insensitive match, but only when it is unambiguous
// (older data may contain both "alice" and "Alice").
export async function findByUsername(username, projection = "") {
    const exact = await User.findOne({ username }).select(projection);
    if (exact) return exact;
    const matches = await User.find({ username }).collation(CASE_INSENSITIVE).select(projection).limit(2);
    return matches.length === 1 ? matches[0] : null;
}

// Request bodies must be plain strings: objects such as {"$ne": null} are query operators.
const str = (value) => (typeof value === "string" ? value : "");

export const login = async (req, res) => {
    const username = str(req.body?.username).trim();
    const password = str(req.body?.password);
    if (!username || !password) return res.status(400).json({ message: "Enter your username and password." });

    const user = await findByUsername(username, "+password");
    const correct = await bcrypt.compare(password, user?.password || DUMMY_HASH);
    if (!user?.password || !correct) return res.status(401).json({ message: BAD_LOGIN });

    // Link Google only after the password proves ownership of this account.
    const linkCode = str(req.body?.linkCode);
    if (linkCode) {
        const link = await OneTimeCode.findOneAndDelete({ codeHash: hashToken(linkCode), type: "link", userId: user._id, expiresAt: { $gt: new Date() } });
        if (link) await User.updateOne({ _id: user._id }, { googleId: link.googleId, email: link.email });
    }

    res.json({ token: await createSession(user), user: publicUser(user) });
};

export const register = async (req, res) => {
    const name = str(req.body?.name).trim();
    const username = str(req.body?.username).trim();
    const password = str(req.body?.password);

    if (!name || !username || password.length < 6) {
        return res.status(400).json({ message: "Name, username, and a password of at least 6 characters are required." });
    }
    if (name.length > 80 || username.length > 254) return res.status(400).json({ message: "That name or username is too long." });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ message: "Use a password of 72 characters or fewer." });

    const taken = { message: "That username is already registered. Try signing in instead." };
    if (await User.exists({ username }).collation(CASE_INSENSITIVE)) return res.status(409).json(taken);

    try {
        const user = await User.create({ name, username, password: await bcrypt.hash(password, 10) });
        res.status(201).json({ message: "User Registered", token: await createSession(user), user: publicUser(user) });
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json(taken);
        throw error;
    }
};

export const me = (req, res) => res.json({ user: publicUser(req.user) });

export const logout = async (req, res) => {
    await Session.deleteOne({ tokenHash: hashToken(readToken(req)) });
    res.status(204).end();
};

export const getUserHistory = async (req, res) => {
    const meetings = await Meeting.find({ user_id: req.user.username }).sort({ date: -1 }).limit(100).lean();
    const counts = await Message.aggregate([
        { $match: { sessionId: { $in: meetings.map(m => m.sessionId).filter(Boolean) } } },
        { $group: { _id: "$sessionId", count: { $sum: 1 } } }
    ]);
    const bySession = new Map(counts.map(c => [c._id, c.count]));
    res.json({
        meetings: meetings.map(m => ({
            _id: m._id,
            // Older records stored the whole meeting URL.
            meetingCode: normalizeRoomCode(m.meetingCode) || m.meetingCode,
            date: m.date,
            messageCount: bySession.get(m.sessionId) || 0
        }))
    });
};

export const getMeetingMessages = async (req, res) => {
    const meeting = /^[a-f0-9]{24}$/i.test(req.params.id)
        ? await Meeting.findOne({ _id: req.params.id, user_id: req.user.username }).lean()
        : null;
    if (!meeting) return res.status(404).json({ message: "Meeting not found." });
    const messages = meeting.sessionId
        ? await Message.find({ sessionId: meeting.sessionId }).sort({ createdAt: 1 }).limit(500).lean()
        : [];
    res.json({ messages: messages.map(m => ({ id: m._id, sender: m.sender, text: m.text, at: m.createdAt })) });
};

export const addToHistory = async (req, res) => {
    const code = normalizeRoomCode(req.body?.meeting_code);
    if (!code) return res.status(400).json({ message: "A valid meeting code is required." });
    if (await Meeting.exists({ user_id: req.user.username, meetingCode: code })) {
        return res.json({ message: "Meeting already recorded" });
    }
    await Meeting.create({ user_id: req.user.username, meetingCode: code });
    res.status(201).json({ message: "Added code to history" });
};
