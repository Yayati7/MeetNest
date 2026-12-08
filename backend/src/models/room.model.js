import mongoose, { Schema } from "mongoose";

// A room code can be reused. sessionId separates one meeting from the next, so
// people joining later never see an earlier group's chat.
const roomSchema = new Schema({
  code: { type: String, required: true, unique: true },
  sessionId: { type: String, required: true },
  emptiedAt: { type: Date, default: null }
}, { timestamps: true });

export const Room = mongoose.model("Room", roomSchema);
