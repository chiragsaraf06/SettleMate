require("dotenv").config();
const express = require("express");
const app = express();
const PORT = 3000;
app.get("/", (req, res) => {
  res.send("Welcome to SettleMate API!");
});
app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "SettleMate API is healthy",
  });
});
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
