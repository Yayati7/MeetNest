import { Router } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import { addToHistory, getMeetingMessages, getUserHistory, login, logout, me, register } from "../controllers/user.controller.js";
import { googleCallback, googleExchange, googleStart } from "../controllers/google.controller.js";

const router = Router();
const authLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authRateLimit,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many attempts. Please wait a few minutes and try again." }
});

router.post("/login", authLimit, login);
router.post("/register", authLimit, register);
router.get("/google", googleStart);
router.get("/google/callback", googleCallback);
router.post("/google/exchange", authLimit, googleExchange);
router.get("/me", requireAuth, me);
router.post("/logout", logout);
router.post("/add_to_activity", requireAuth, addToHistory);
router.get("/history", requireAuth, getUserHistory);
router.get("/history/:id/messages", requireAuth, getMeetingMessages);

export default router;
