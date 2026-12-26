require("dotenv").config();
const express = require("express");
const authRoutes = require("./routes/authRoutes"); //imports that exported router into server.js
const authMiddleware = require("./middleware/authMiddleware");
const groupRoutes = require("./routes/groupRoutes");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

app.use("/api/auth", authRoutes); //registers that router with Express
app.use("/api/groups", groupRoutes);

app.get("/", (req, res) => {
  res.send("Welcome to SettleMate API!");
});

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "SettleMate API is healthy",
  });
});

// Temporary protected route for JWT testing
app.get("/api/test-protected", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    message: "You have accessed a protected route!",
    user: req.user,
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
