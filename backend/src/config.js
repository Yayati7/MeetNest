import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Load the root .env for local and PM2 runs. Variables already set (Docker, shell) win.
const envFile = process.env.ENV_FILE || fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const port = env.PORT || 8000;
// Render sets RENDER and RENDER_EXTERNAL_URL itself, so the public addresses need no manual setup there.
const onRender = Boolean(env.RENDER);
const backendUrl = env.BACKEND_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;

export const config = {
    port,
    mongoUri: env.MONGODB_URI,
    frontendUrl: env.FRONTEND_URL || (onRender ? "https://meetnestfrontend.onrender.com" : "http://localhost:3000"),
    googleClientId: env.GOOGLE_CLIENT_ID,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET,
    googleRedirectUri: env.GOOGLE_REDIRECT_URI || `${backendUrl}/api/v1/users/google/callback`,
    allowedOrigins: env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(",").map(o => o.trim()) : "*",
    // Number of reverse proxies in front of the app (1 behind nginx), so rate limits see real client IPs.
    trustProxy: Number(env.TRUST_PROXY || (onRender ? 1 : 0)),
    authRateLimit: Number(env.AUTH_RATE_LIMIT || 30),
    sessionDays: Number(env.SESSION_DAYS || 30),
    maxParticipants: Number(env.MAX_PARTICIPANTS || 8),
    roomGraceMs: Number(env.ROOM_GRACE_MS || 120000),
    stunUrls: (env.STUN_URLS || "stun:stun.l.google.com:19302").split(","),
    turnUrls: env.TURN_URLS ? env.TURN_URLS.split(",") : [],
    turnSecret: env.TURN_SECRET,
};
