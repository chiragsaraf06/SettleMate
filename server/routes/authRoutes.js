// authRoutes - Authentication router
const express = require("express");
// Importing the controller function.
const { registerUser, loginUser } = require("../controllers/authController");
// Importing body for input validation.
const { body } = require("express-validator");

const router = express.Router();

// Registration input validation
const registerValidation = [
  body("name").trim().notEmpty().withMessage("Name is required"),

  body("email")
    .trim()
    .isEmail()
    .withMessage("Enter a valid email with a valid domain"),

  body("password")
    .isLength({ min: 8 })
    .withMessage("Password must be at least 8 characters long!"),
];

// Registration route
router.post("/register", registerValidation, registerUser); //connects the POST endpoint to that function
// Login route
const loginValidation = [
  body("email").trim().isEmail().withMessage("Enter a valid email"),
  body("password").isString().notEmpty().withMessage("Password is required"),
];
router.post("/login", loginValidation, loginUser);

module.exports = router; //exports the router so server.js can import it.
