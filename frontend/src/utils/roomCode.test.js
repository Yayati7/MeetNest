import { webcrypto } from "node:crypto";
import { createRoomCode, normalizeRoomCode } from "./roomCode";

// The Jest DOM has no Web Crypto.
Object.defineProperty(window, "crypto", { value: webcrypto });

test("accepts codes and full invite links", () => {
    expect(normalizeRoomCode("  Team Sync ")).toBe("team-sync");
    expect(normalizeRoomCode("https://meet.example/abc-123?utm=1#x")).toBe("abc-123");
});

test("rejects empty and reserved codes", () => {
    ["", "   ", "home", "AUTH", "..", "a<b>", null].forEach(value => expect(normalizeRoomCode(value)).toBeNull());
});

test("generates distinct valid codes", () => {
    const code = createRoomCode();
    expect(normalizeRoomCode(code)).toBe(code);
    expect(createRoomCode()).not.toBe(code);
});
