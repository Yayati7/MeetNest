import { createHmac } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { config } from "../config.js";

const router = Router();

router.get("/health", (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
});

// TURN credentials are short-lived (coturn "use-auth-secret"); the shared secret stays on the server.
router.get("/ice", (req, res) => {
    const iceServers = [{ urls: config.stunUrls }];
    if (config.turnUrls.length && config.turnSecret) {
        const username = `${Math.floor(Date.now() / 1000) + 6 * 3600}:meetnest`;
        const credential = createHmac("sha1", config.turnSecret).update(username).digest("base64");
        iceServers.push({ urls: config.turnUrls, username, credential });
    }
    res.set("Cache-Control", "no-store").json({ iceServers });
});

export default router;
