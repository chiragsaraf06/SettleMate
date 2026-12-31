/**
 * @fileoverview Initializes the Express application, configures middleware,
 * registers API routes and starts the backend server.
 */

// 1. Load environment variables from .env
require("dotenv").config();

// 2. Import packages and route modules
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const groupRoutes = require("./routes/groupRoutes");

// 3. Initialize Express
const app = express();

// 4. CORS: allow the React frontend to call this API
// Local: http://localhost:5173 | Production: CLIENT_URL
const allowedOrigins = ["http://localhost:5173", process.env.CLIENT_URL].filter(
  Boolean,
);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// 5. Parse JSON request bodies
app.use(express.json());

// 6. API routes
app.use("/api/auth", authRoutes); // Register and login
app.use("/api/groups", groupRoutes); // Groups, expenses and settlements

// 7. Root endpoint: confirms the API is running
app.get("/", (req, res) => {
  res.send("Welcome to SettleMate API!");
});

// 8. Health check: used by deployment monitoring
app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "SettleMate API is healthy",
  });
});

// 9. 404 handler: runs when no route above matched
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// 10. Error handler: needs all 4 parameters
app.use((err, req, res, next) => {
  console.error(err.message);
  const status = err.status || 500;

  res.status(status).json({
    success: false,
    message: status === 400 ? "Invalid request body" : "Something went wrong",
  });
});

// 11. Start the server (Render provides PORT; local default is 3000)
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`SettleMate API running on port ${PORT}`);
});
