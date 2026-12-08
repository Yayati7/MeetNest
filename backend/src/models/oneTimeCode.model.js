import mongoose, { Schema } from "mongoose";

// Short-lived codes used to finish Google sign-in without putting a session token in a URL.
const oneTimeCodeSchema = new Schema({
  codeHash: { type: String, required: true, unique: true },
  type: { type: String, enum: ["exchange", "link"], required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  nonce: String,
  googleId: String,
  email: String,
  expiresAt: { type: Date, required: true, expires: 0 }
});

export const OneTimeCode = mongoose.model("OneTimeCode", oneTimeCodeSchema);
