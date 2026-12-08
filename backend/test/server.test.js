// Integration tests against a real server and a throwaway database.
// Needs MongoDB; set TEST_MONGODB_URI to override the default.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { io } from "socket.io-client";

const PORT = 8790;
const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/meetnest_test_tmp";
const BASE = `http://127.0.0.1:${PORT}`;
const cwd = fileURLToPath(new URL("..", import.meta.url));
let server;
const sockets = [];

before(async () => {
    await mongoose.connect(URI);
    await mongoose.connection.dropDatabase();
    server = spawn(process.execPath, ["src/app.js"], {
        cwd,
        env: { ...process.env, PORT, MONGODB_URI: URI, ROOM_GRACE_MS: "300", MAX_PARTICIPANTS: "3", AUTH_RATE_LIMIT: "100",
               TURN_URLS: "turn:turn.example.test:3478", TURN_SECRET: "test-secret", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }
    });
    server.stderr.on("data", d => process.stderr.write(d));
    await new Promise((resolve, reject) => {
        server.stdout.on("data", d => String(d).includes("LISTENING") && resolve());
        server.on("exit", () => reject(new Error("server exited")));
    });
});

after(async () => {
    sockets.forEach(s => s.close());
    server.kill();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

const api = async (method, path, body, token) => {
    const res = await fetch(`${BASE}/api/v1${path}`, {
        method, redirect: "manual",
        headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body)
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
};
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const client = async () => {
    const socket = io(BASE, { transports: ["websocket"], reconnection: false });
    socket.events = [];
    socket.onAny((...e) => socket.events.push(e));
    sockets.push(socket);
    await new Promise(r => socket.on("connect", r));
    return socket;
};
const join = (socket, room, username, extra = {}) =>
    socket.timeout(4000).emitWithAck("join-call", { room, username, media: { video: true, audio: true }, ...extra });
const send = (socket, text) => socket.timeout(4000).emitWithAck("chat-message", { text });

let alice;

test("register signs the user in and rejects duplicates in any case", async () => {
    const res = await api("POST", "/users/register", { name: "Alice", username: "alice", password: "secret1" });
    assert.equal(res.status, 201);
    alice = res.body.token;
    assert.equal((await api("GET", "/users/me", null, alice)).body.user.username, "alice");
    assert.equal((await api("POST", "/users/register", { name: "A", username: "ALICE", password: "secret1" })).status, 409);
});

test("login: valid, case-insensitive, and identical failures", async () => {
    assert.equal((await api("POST", "/users/login", { username: "Alice", password: "secret1" })).status, 200);
    const wrong = await api("POST", "/users/login", { username: "alice", password: "nope12" });
    const unknown = await api("POST", "/users/login", { username: "ghost", password: "nope12" });
    assert.equal(wrong.status, 401);
    assert.deepEqual([unknown.status, unknown.body], [wrong.status, wrong.body]);
});

test("query operators cannot be used to log in", async () => {
    const res = await api("POST", "/users/login", { username: { $ne: null }, password: "secret1" });
    assert.equal(res.status, 400);
    assert.equal(res.body.token, undefined);
});

test("history needs a valid token", async () => {
    assert.equal((await api("GET", "/users/history")).status, 401);
    assert.equal((await api("GET", "/users/history", null, "stale")).status, 401);
    assert.equal((await api("POST", "/users/add_to_activity", { meeting_code: "x" })).status, 401);
});

test("sessions are per device, hashed at rest, revocable and expiring", async () => {
    const second = (await api("POST", "/users/login", { username: "alice", password: "secret1" })).body.token;
    assert.equal((await api("GET", "/users/me", null, alice)).status, 200);
    const stored = await mongoose.connection.collection("sessions").find().toArray();
    assert.ok(stored.every(s => s.tokenHash !== second && s.expiresAt > new Date()));
    await api("POST", "/users/logout", null, second);
    assert.equal((await api("GET", "/users/me", null, second)).status, 401);

    const third = (await api("POST", "/users/login", { username: "alice", password: "secret1" })).body.token;
    await mongoose.connection.collection("sessions").updateMany({}, [{ $set: { expiresAt: { $cond: [{ $eq: ["$tokenHash", (await import("../src/utils/tokens.js")).hashToken(third)] }, new Date(0), "$expiresAt"] } } }]);
    assert.equal((await api("GET", "/users/me", null, third)).status, 401);
});

test("malformed socket events do not crash the server", async () => {
    const socket = await client();
    socket.emit("join-call");
    socket.emit("chat-message");
    socket.emit("signal");
    socket.emit("media-update", null);
    assert.equal((await join(socket, "home", "x")).ok, false);
    assert.equal((await api("GET", "/health")).body.ok, true);
    socket.close();
});

test("rooms: codes normalise, state syncs, events stay inside the room", async () => {
    const a = await client(), b = await client(), outsider = await client();
    assert.deepEqual((await join(a, "Team-Room", "Ann", { media: { video: false, audio: false } })).participants, []);
    const joined = await join(b, "https://example.test/team-room?utm=1", "Ben");
    assert.equal(joined.room, "team-room");
    assert.deepEqual([joined.participants[0].username, joined.participants[0].audio], ["Ann", false]);
    assert.equal((await join(b, "team-room", "Ben")).ok, false, "duplicate join refused");
    await join(outsider, "elsewhere", "Eve");

    outsider.emit("signal", a.id, { description: "x" });
    outsider.emit("media-update", { video: true });
    await send(outsider, "private to elsewhere");
    await wait(200);
    assert.ok(!a.events.some(([name]) => name !== "user-joined"), "nothing leaked across rooms");

    assert.equal((await send(a, "hello")).ok, true);
    await wait(100);
    const received = b.events.filter(([name]) => name === "chat-message");
    assert.equal(received.length, 1);
    assert.equal(received[0][1].sender, "Ann", "sender comes from the server");

    const c = await client(), d = await client();
    assert.equal((await join(c, "team-room", "Cy")).messages.length, 1);
    assert.match((await join(d, "team-room", "Di")).error, /full/);
    c.close();
    await wait(150);
    assert.ok(a.events.some(([name]) => name === "user-left"));
    [a, b, outsider, d].forEach(s => s.close());
});

test("chat survives a brief drop but is not shown to a later meeting", async () => {
    const a = await client();
    await join(a, "reuse", "Ann", { token: alice });
    await send(a, "first meeting");
    a.close();
    await wait(50);
    const back = await client();
    assert.equal((await join(back, "reuse", "Ann", { token: alice })).messages.length, 1);
    back.close();
    await wait(600);
    const stranger = await client();
    assert.equal((await join(stranger, "reuse", "Stranger")).messages.length, 0);
    stranger.close();
});

test("history belongs to the signed-in user, with chat, and is private", async () => {
    const { meetings } = (await api("GET", "/users/history", null, alice)).body;
    assert.deepEqual(meetings.map(m => [m.meetingCode, m.messageCount]), [["reuse", 1]]);
    const chat = await api("GET", `/users/history/${meetings[0]._id}/messages`, null, alice);
    assert.equal(chat.body.messages[0].text, "first meeting");

    const bob = (await api("POST", "/users/register", { name: "Bob", username: "bob", password: "secret1" })).body.token;
    assert.equal((await api("GET", `/users/history/${meetings[0]._id}/messages`, null, bob)).status, 404);

    const spoof = await client();
    await join(spoof, "spoofed", "alice");
    await wait(150);
    assert.equal((await api("GET", "/users/history", null, alice)).body.meetings.length, 1);
    spoof.close();
});

test("ICE endpoint issues short-lived TURN credentials without the secret", async () => {
    const res = await api("GET", "/ice");
    const turn = res.body.iceServers[1];
    assert.ok(Number(turn.username.split(":")[0]) > Date.now() / 1000);
    assert.ok(turn.credential);
    assert.ok(!JSON.stringify(res.body).includes("test-secret"));
});

test("Google: unconfigured start, bad state and bad exchange fail safely", async () => {
    const start = await api("GET", "/users/google");
    assert.match(start.headers.get("location"), /error=google_not_configured/);
    const callback = await api("GET", "/users/google/callback?code=x&state=y");
    assert.match(callback.headers.get("location"), /error=google_state_invalid/);
    assert.equal((await api("POST", "/users/google/exchange", { code: "x", nonce: "y" })).status, 401);
});

test("Google account resolution never auto-links a password account", async () => {
    const { resolveGoogleUser } = await import("../src/controllers/google.controller.js");
    await api("POST", "/users/register", { name: "Squatter", username: "victim@example.com", password: "secret1" });
    const blocked = await resolveGoogleUser({ sub: "g-1", email: "Victim@example.com", name: "Victim" });
    assert.ok(blocked.linkRequired && !blocked.user);
    const fresh = await resolveGoogleUser({ sub: "g-2", email: "new@example.com", name: "New" });
    assert.equal(fresh.user.username, "new@example.com");
    const again = await resolveGoogleUser({ sub: "g-2", email: "new@example.com" });
    assert.equal(String(again.user._id), String(fresh.user._id));
});
