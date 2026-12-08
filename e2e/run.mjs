// End-to-end test: builds the frontend, starts a backend on a throwaway database and
// drives three separate browser users with fake camera and microphone.
// Needs MongoDB and an installed Google Chrome.  Run: npm install && npm test
import { chromium } from "playwright-core";
import { execSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(here, ".build");
const shots = path.join(here, "shots");
const WEB = 4567, API = 8765, BASE = `http://localhost:${WEB}`;
const DB = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/meetnest_e2e_tmp";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

mkdirSync(shots, { recursive: true });
if (!process.env.SKIP_BUILD) {
    execSync("npx react-scripts build", { cwd: path.join(here, "../frontend"), stdio: "ignore", env: { ...process.env, BUILD_PATH: build, REACT_APP_SERVER_URL: `http://localhost:${API}` } });
}

const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".jpg": "image/jpeg" };
const web = createServer((req, res) => {
    let file = path.join(build, decodeURIComponent(req.url.split("?")[0]));
    if (!file.startsWith(build) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(build, "index.html");
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    createReadStream(file).pipe(res);
}).listen(WEB);

let backend;
async function startBackend() {
    backend = spawn(process.execPath, ["src/app.js"], {
        cwd: path.join(here, "../backend"),
        env: { ...process.env, PORT: API, MONGODB_URI: DB, AUTH_RATE_LIMIT: "200", FRONTEND_URL: BASE, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }
    });
    backend.stderr.on("data", d => process.stderr.write(d));
    await new Promise(r => backend.stdout.on("data", d => String(d).includes("LISTENING") && r()));
}

let failures = 0;
const check = (name, ok, detail = "") => {
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  -> ${detail}`}`);
    if (!ok) failures += 1;
};
// Poll until the predicate holds, so the test does not depend on fixed delays.
async function eventually(name, read, expected, timeout = 15000) {
    const end = Date.now() + timeout;
    let value;
    do {
        value = await read();
        if (JSON.stringify(value) === JSON.stringify(expected)) return check(name, true);
        await sleep(200);
    } while (Date.now() < end);
    check(name, false, JSON.stringify(value));
}

await startBackend();
const browser = await chromium.launch({ channel: "chrome", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const pageErrors = [];

async function user(viewport = { width: 1366, height: 800 }) {
    const context = await browser.newContext({ viewport, permissions: ["camera", "microphone"] });
    await context.addInitScript(() => {
        // A 1000px-wide canvas stands in for the screen (the fake camera is 640px).
        navigator.mediaDevices.getDisplayMedia = async () => {
            const canvas = Object.assign(document.createElement("canvas"), { width: 1000, height: 500 });
            const g = canvas.getContext("2d");
            setInterval(() => { g.fillStyle = "#357"; g.fillRect(0, 0, 1000, 500); }, 100);
            return canvas.captureStream(10);
        };
        const Native = window.RTCPeerConnection;
        window.__pcs = [];
        window.RTCPeerConnection = class extends Native { constructor(c) { super(c); window.__pcs.push(this); } };
    });
    const page = await context.newPage();
    page.on("pageerror", e => pageErrors.push(e.message));
    page.on("console", m => m.type() === "warning" && /Signalling|Offer failed|Track swap|ICE restart/.test(m.text()) && pageErrors.push(m.text()));
    return page;
}

// name -> video width of every tile, sorted by name
const tiles = (page) => page.$$eval('[data-testid="tile"]', els => els.map(e => `${e.dataset.name}:${e.querySelector("video").videoWidth}`).sort());
const livePeers = (page) => page.evaluate(() => window.__pcs.filter(pc => pc.connectionState === "connected").length);
const inboundAudio = (page) => page.evaluate(async () => {
    let flowing = 0;
    for (const pc of window.__pcs.filter(p => p.connectionState === "connected")) {
        (await pc.getStats()).forEach(r => { if (r.type === "inbound-rtp" && r.kind === "audio" && r.packetsReceived > 0) flowing += 1; });
    }
    return flowing;
});
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
async function join(page, code, name) {
    await page.goto(`${BASE}/${code}`);
    await page.fill("#meeting-name", name);
    await page.getByRole("button", { name: /JOIN THE MEETING/ }).and(page.locator(":enabled")).waitFor();
    // Headless Chrome sometimes reports the fake camera as missing; use the app's own retry.
    for (let i = 0; i < 3 && await page.getByRole("button", { name: "Try again" }).count(); i += 1) {
        await page.getByRole("button", { name: "Try again" }).click();
        await sleep(1000);
    }
    await page.getByRole("button", { name: /JOIN THE MEETING/ }).click();
}

try {
    const a = await user(), b = await user(), c = await user();

    // Authentication
    await a.goto(`${BASE}/home`);
    await a.waitForURL("**/auth");
    check("protected route redirects to sign-in", true);
    await click(a, "Continue with Google");
    await a.getByRole("alert").waitFor();
    check("unconfigured Google sign-in explains itself", (await a.getByRole("alert").innerText()).includes("isn’t set up"));
    await a.goto(`${BASE}/auth`);
    await a.getByRole("tab", { name: "Create account" }).click();
    await a.locator(".authSubmit").click();
    check("empty sign-up shows inline errors", (await a.locator(".fieldError").count()) === 3);
    await a.getByLabel("Full name").fill("Alice");
    await a.getByLabel("Email or username").fill("alice@example.com");
    await a.locator("#auth-password").fill("secret1");
    await click(a, "Show password");
    check("password can be shown", (await a.locator("#auth-password").getAttribute("type")) === "text");
    await a.screenshot({ path: path.join(shots, "auth.png") });
    let started = Date.now();
    await a.locator(".authSubmit").click();
    await a.waitForURL("**/home");
    check(`sign-up goes straight to the dashboard (${Date.now() - started} ms)`, true);
    await a.reload();
    await a.getByText("WELCOME, ALICE").waitFor();
    check("session persists across reload", true);
    await click(a, "Sign Out");
    await a.goto(`${BASE}/auth`);
    await a.getByLabel("Email or username").fill("alice@example.com");
    await a.locator("#auth-password").fill("wrong-password");
    await a.locator(".authSubmit").click();
    await a.getByRole("alert").waitFor();
    check("wrong password shows a message", (await a.getByRole("alert").innerText()).startsWith("Incorrect"));
    await a.locator("#auth-password").fill("secret1");
    started = Date.now();
    await a.locator("#auth-password").press("Enter");
    await a.waitForURL("**/home");
    check(`sign-in (${Date.now() - started} ms)`, true);
    await sleep(600);
    await a.screenshot({ path: path.join(shots, "home.png") });

    // Three-way call, joined from an uppercase link
    await join(a, "Room42", "Alice");
    await join(b, "room42", "Bob");
    await eventually("two-way video", () => tiles(a), ["Bob:640", "You:640"]);
    await click(a, "Mute microphone");
    await click(a, "Turn camera off");
    await join(c, "room42", "Cara");
    await eventually("third user sees both", () => tiles(c), ["Alice:640", "Bob:640", "You:640"]);
    await eventually("mesh fully connected", async () => [await livePeers(a), await livePeers(b), await livePeers(c)], [2, 2, 2]);
    await eventually("audio packets arrive from both peers", () => inboundAudio(b), 2);
    const aliceTile = c.locator('[data-name="Alice"]');
    check("late joiner sees existing mute and camera state",
        (await aliceTile.getByLabel("Muted").count()) === 1 && (await aliceTile.locator("video").evaluate(v => getComputedStyle(v).opacity)) === "0");
    await click(a, "Unmute microphone");
    await click(a, "Turn camera on");
    await eventually("unmute reaches others", () => aliceTile.getByLabel("Microphone on").count(), 1);

    // Screen sharing, twice
    for (const round of [1, 2]) {
        await click(a, "Share screen");
        await eventually(`share ${round}: others receive the screen`, async () => (await tiles(b)).includes("Alice:1000") && (await tiles(c)).includes("Alice:1000"), true);
        if (round === 1) await b.screenshot({ path: path.join(shots, "screenshare.png") });
        await click(a, "Stop screen sharing");
        await eventually(`share ${round}: others return to the camera`, async () => (await tiles(b)).includes("Alice:640") && (await tiles(c)).includes("Alice:640"), true);
    }

    // Layout: every tile inside the viewport and none overlapping
    const overlaps = await a.$$eval('[data-testid="tile"]', els => {
        const r = els.map(e => e.getBoundingClientRect());
        return r.some((x, i) => x.top < 0 || x.bottom > innerHeight || x.right > innerWidth ||
            r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1));
    });
    check("three tiles fit without overlap", !overlaps);

    // Chat
    await click(b, "Open chat");
    await click(a, "Open chat");
    await a.getByLabel("Type a message").fill("hello");
    await a.getByLabel("Type a message").press("Enter");
    await eventually("Enter sends one message", () => b.getByText("hello", { exact: true }).count(), 1);
    check("no unread badge while chat is open", (await b.locator(".MuiBadge-badge:not(.MuiBadge-invisible)").count()) === 0);
    await eventually("unread badge while chat is closed", () => c.locator(".MuiBadge-badge").innerText(), "1");
    await a.screenshot({ path: path.join(shots, "room-chat.png") });
    await click(a, "Hide chat");
    await click(a, "Show people");
    check("people panel lists everyone", (await a.locator('aside li').count()) === 3);
    await a.screenshot({ path: path.join(shots, "room-people.png") });
    await click(a, "Close people");

    // Server restart
    backend.kill();
    await a.getByText("Reconnecting…", { exact: true }).waitFor();
    check("lost connection is shown", true);
    await startBackend();
    await eventually("reconnect: no ghost tiles", () => tiles(a), ["Bob:640", "Cara:640", "You:640"], 30000);
    await eventually("reconnect: media flows again", async () => [await livePeers(a), await livePeers(b), await livePeers(c)], [2, 2, 2], 30000);
    await click(a, "Open chat");
    await eventually("reconnect: chat history kept", () => a.getByText("hello", { exact: true }).count(), 1);
    await a.getByLabel("Type a message").fill("after-restart");
    await click(a, "Send");
    await sleep(1000);
    check("reconnect: no duplicate messages", (await a.getByText("after-restart", { exact: true }).count()) === 1 && (await b.getByText("after-restart", { exact: true }).count()) === 1);
    await click(a, "Hide chat");
    await a.screenshot({ path: path.join(shots, "room.png") });

    // Leaving
    await c.close();
    await eventually("closed tab is removed", () => tiles(a), ["Bob:640", "You:640"]);
    await click(a, "Leave call");
    await a.waitForURL("**/home");
    await eventually("leaver is removed for others", () => b.locator('[data-testid="tile"]').count(), 1);

    // History
    await a.goto(`${BASE}/history`);
    await a.getByRole("button", { name: /View chat/ }).click();
    await a.getByText("after-restart").waitFor();
    check("history lists the meeting with its chat", (await a.locator(".historyCard").count()) === 1);
    await a.screenshot({ path: path.join(shots, "history.png") });
    await a.evaluate(() => localStorage.setItem("token", "stale"));
    await a.reload();
    await a.waitForURL("**/auth");
    check("expired session returns to sign-in", true);

    // No camera or microphone
    const denied = await user();
    await denied.context().addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; });
    await denied.goto(`${BASE}/nomedia`);
    await denied.getByRole("alert").waitFor();
    check("blocked permissions are explained", (await denied.getByRole("alert").innerText()).includes("blocked"));
    await denied.getByRole("button", { name: /JOIN THE MEETING/ }).click();
    await join(b, "nomedia", "Bob");
    await eventually("user without devices still receives video", () => tiles(denied), ["Bob:640", "You:0"]);

    // Mobile
    const phone = await user({ width: 390, height: 740 });
    for (const [route, file] of [["/", "m-landing"], ["/auth", "m-auth"], ["/phone", "m-lobby"]]) {
        await phone.goto(`${BASE}${route}`);
        await sleep(900);
        await phone.screenshot({ path: path.join(shots, `${file}.png`) });
        check(`mobile ${route}: no horizontal scroll`, await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await join(phone, "nomedia", "Phone");
    await eventually("mobile joins a call", async () => (await tiles(phone)).length, 3);
    await sleep(1000);
    await phone.screenshot({ path: path.join(shots, "m-room.png") });
    await click(phone, "Open chat");
    await sleep(400);
    await phone.screenshot({ path: path.join(shots, "m-chat.png") });
} catch (error) {
    check("test run completed", false, error.message);
}

check(`no page or signalling errors`, pageErrors.length === 0, [...new Set(pageErrors)].slice(0, 5).join(" | "));
await browser.close();
backend.kill();
web.close();
const { default: mongoose } = await import("../backend/node_modules/mongoose/index.js");
await mongoose.connect(DB);
await mongoose.connection.dropDatabase();
await mongoose.disconnect();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
