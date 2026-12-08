import { randomUUID } from "node:crypto";
import { Server } from "socket.io";
import { config } from "../config.js";
import { Meeting } from "../models/meeting.model.js";
import { Message } from "../models/message.model.js";
import { Room } from "../models/room.model.js";
import { findUserByToken } from "../middleware/auth.js";
import { normalizeRoomCode } from "../utils/roomCode.js";

const STALE_SESSION_MS = 12 * 3600 * 1000;
const rooms = new Map(); // code -> { members: Map<socketId, participant>, session: Promise<sessionId> }

// Reuse the current meeting after a brief drop or server restart; otherwise start a new one.
async function openSession(code) {
    const room = await Room.findOne({ code });
    const now = Date.now();
    const expired = !room
        || (room.emptiedAt && now - room.emptiedAt > config.roomGraceMs)
        || now - room.updatedAt > STALE_SESSION_MS;
    const sessionId = expired ? randomUUID() : room.sessionId;
    await Room.updateOne({ code }, { sessionId, emptiedAt: null }, { upsert: true });
    return sessionId;
}

const cleanMedia = (media) => ({ video: media?.video === true, audio: media?.audio === true, screen: media?.screen === true });
const cleanName = (name) => (typeof name === "string" ? name.trim().slice(0, 32) : "") || "Guest";
const toWire = (m) => ({ id: String(m._id), text: m.text, sender: m.sender, senderKey: m.senderKey, at: m.createdAt });

export const connectToSocket = (server) => {
    const io = new Server(server, {
        cors: { origin: config.allowedOrigins, methods: ["GET", "POST"] },
        maxHttpBufferSize: 100 * 1024
    });

    const leave = (socket) => {
        const code = socket.data.room;
        if (!code) return;
        socket.data.room = null;
        socket.leave(code);
        const room = rooms.get(code);
        if (!room?.members.delete(socket.id)) return;
        io.to(code).emit("user-left", socket.id);
        if (room.members.size === 0) {
            rooms.delete(code);
            Room.updateOne({ code }, { emptiedAt: new Date() }).catch(e => console.error("Unable to close room:", e.message));
        }
    };

    io.on("connection", (socket) => {
        // Handlers must never take the process down, whatever a client sends.
        const on = (event, handler) => socket.on(event, async (...args) => {
            const ack = typeof args.at(-1) === "function" ? args.pop() : () => {};
            try {
                await handler(ack, ...args);
            } catch (error) {
                console.error(`Socket event "${event}" failed:`, error);
                ack({ ok: false, error: "The server hit a problem. Please try again." });
            }
        });

        on("join-call", async (ack, payload) => {
            const code = normalizeRoomCode(payload?.room);
            if (!code) return ack({ ok: false, error: "That meeting code isn’t valid." });
            if (socket.data.joining || socket.data.room) return ack({ ok: false, error: "Already in a meeting." });
            socket.data.joining = true;
            try {
                let room = rooms.get(code);
                if (!room) {
                    room = { members: new Map(), session: openSession(code) };
                    rooms.set(code, room);
                }
                let sessionId;
                try {
                    sessionId = await room.session;
                } catch (error) {
                    if (room.members.size === 0) rooms.delete(code);
                    throw error;
                }
                const user = await findUserByToken(payload.token);
                const history = await Message.find({ sessionId }).sort({ createdAt: -1 }).limit(200).lean();
                if (!socket.connected) {
                    if (room.members.size === 0) rooms.delete(code);
                    return;
                }
                // The room may have emptied while we waited, and someone else may have reopened it.
                const current = rooms.get(code);
                if (!current) rooms.set(code, room);
                else if (current !== room) {
                    room = current;
                    sessionId = await current.session;
                }
                if (room.members.size >= config.maxParticipants) {
                    return ack({ ok: false, error: `This meeting is full (${config.maxParticipants} people).` });
                }

                const participant = { id: socket.id, username: cleanName(payload.username), ...cleanMedia(payload.media) };
                const others = [...room.members.values()];
                room.members.set(socket.id, participant);
                Object.assign(socket.data, { room: code, sessionId, senderKey: String(payload.clientKey || socket.id).slice(0, 64) });
                socket.join(code);
                socket.to(code).emit("user-joined", participant);
                ack({ ok: true, room: code, participants: others, messages: history.reverse().map(toWire) });

                if (user) {
                    await Meeting.updateOne(
                        { user_id: user.username, meetingCode: code, sessionId },
                        { $setOnInsert: { date: new Date() } },
                        { upsert: true }
                    );
                }
            } finally {
                socket.data.joining = false;
            }
        });

        on("signal", (ack, toId, message) => {
            const members = rooms.get(socket.data.room)?.members;
            if (members?.has(toId) && typeof message === "object") io.to(toId).emit("signal", socket.id, message);
        });

        on("chat-message", async (ack, payload) => {
            const { room: code, sessionId, senderKey } = socket.data;
            const participant = rooms.get(code)?.members.get(socket.id);
            if (!participant) return ack({ ok: false, error: "You’re not in this meeting." });
            const text = typeof payload?.text === "string" ? payload.text.trim() : "";
            if (!text || text.length > 2000) return ack({ ok: false, error: "Messages must be 1–2000 characters." });

            const now = Date.now();
            socket.data.sent = (socket.data.sent || []).filter(t => now - t < 10000);
            if (socket.data.sent.length >= 20) return ack({ ok: false, error: "You’re sending messages too quickly." });
            socket.data.sent.push(now);

            const saved = await Message.create({ roomCode: code, sessionId, sender: participant.username, senderKey, text });
            io.to(code).emit("chat-message", toWire(saved));
            ack({ ok: true });
        });

        on("media-update", (ack, media) => {
            const participant = rooms.get(socket.data.room)?.members.get(socket.id);
            if (!participant) return;
            Object.assign(participant, cleanMedia(media));
            socket.to(socket.data.room).emit("media-update", socket.id, cleanMedia(media));
        });

        on("leave-call", () => leave(socket));
        socket.on("disconnect", () => leave(socket));
    });

    return io;
};

export default connectToSocket;
