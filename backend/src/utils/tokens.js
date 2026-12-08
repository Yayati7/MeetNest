import { createHash, randomBytes } from "node:crypto";

export const randomToken = () => randomBytes(32).toString("hex");
// Tokens are high-entropy random values, so a fast hash is enough to keep them useless if the database leaks.
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
