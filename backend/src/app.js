import { config } from "./config.js";
import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import cors from "cors";
import connectToSocket from "./controllers/socketManager.js";
import userRoutes from "./routes/users.routes.js";
import systemRoutes from "./routes/system.routes.js";

const app = express();
const server = createServer(app);
connectToSocket(server);

app.set("trust proxy", config.trustProxy);
app.disable("x-powered-by");
app.use(cors({ origin: config.allowedOrigins }));
app.use(express.json({ limit: "40kb" }));

app.use("/api/v1/users", userRoutes);
app.use("/api/v1", systemRoutes);

// Express 5 forwards rejected promises here. Log the detail, return a safe message.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  if (status >= 500) console.error(`${req.method} ${req.path} failed:`, error);
  res.status(status).json({ message: status >= 500 ? "The server hit a problem. Please try again." : "That request could not be read." });
});

const start = async () => {
  try {
    const connectionDb = await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log(`MONGO Connected DB Host: ${connectionDb.connection.host}`);
    server.listen(config.port, () => console.log(`LISTENING ON PORT ${config.port}`));
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

start();
