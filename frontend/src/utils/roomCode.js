// Keep in step with backend/src/utils/roomCode.js
const RESERVED = new Set(["home", "history", "auth"]);

export function normalizeRoomCode(input) {
    if (typeof input !== "string") return null;
    let value = input.trim();
    if (/^https?:\/\//i.test(value)) {
        try { value = new URL(value).pathname; } catch { return null; }
    }
    value = value.split(/[?#]/)[0].split("/").filter(Boolean).pop() || "";
    try { value = decodeURIComponent(value); } catch { return null; }
    value = value.trim().toLowerCase().replace(/\s+/g, "-");
    if (!/^[\p{L}\p{N}_.~-]{1,64}$/u.test(value) || RESERVED.has(value) || /^\.+$/.test(value)) return null;
    return value;
}

export const randomHex = (bytes = 16) =>
    Array.from(window.crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, "0")).join("");

export function createRoomCode() {
    const letters = "abcdefghjkmnpqrstuvwxyz";
    const chars = Array.from(window.crypto.getRandomValues(new Uint8Array(10)), b => letters[b % letters.length]).join("");
    return `${chars.slice(0, 3)}-${chars.slice(3, 7)}-${chars.slice(7)}`;
}
