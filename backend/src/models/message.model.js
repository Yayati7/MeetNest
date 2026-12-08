import mongoose, { Schema } from "mongoose";

const messageSchema = new Schema({
  roomCode: { type: String, required: true },
  sessionId: { type: String, required: true },
  sender: { type: String, required: true },
  senderKey: String,
  text: { type: String, required: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now }
});
messageSchema.index({ sessionId: 1, createdAt: 1 });

export const Message = mongoose.model("Message", messageSchema);
