require("dotenv").config();
const pool = require("./config/db");
async function testConnection() {
  try {
    const [rows] = await pool.query("SELECT 1 AS result");
    console.log("Database connected successfully!");
    console.log(rows);
  } catch (error) {
    console.error("Database connection failed:", error.message);
  } finally {
    await pool.end();
  }
}
testConnection();
