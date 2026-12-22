const { validationResult } = require("express-validator");
const pool = require("../config/db");
const bcrypt = require("bcrypt");
// Registration controller
const registerUser = async (req, res) => {
  // Check for validation errors
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      errors: errors.array(),
    });
  }

  const { name, password } = req.body;
  const email = req.body.email.trim().toLowerCase();

  try {
    // Check whether email already exists
    const [existingUsers] = await pool.execute(
      "SELECT user_id FROM users WHERE email = ?",
      [email],
    );

    if (existingUsers.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered",
      });
    }

    // Hash the user's password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // Insert new user into database
    const [result] = await pool.execute(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      [name.trim(), email, passwordHash],
    );

    return res.status(201).json({
      success: true,
      message: "User registered successfully!",
      user: {
        user_id: result.insertId,
        name: name.trim(),
        email: email,
      },
    });
  } catch (error) {
    console.error("Registration error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = { registerUser };
