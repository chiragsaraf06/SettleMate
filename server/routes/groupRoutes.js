const express = require("express");
const { body } = require("express-validator");

const authMiddleware = require("../middleware/authMiddleware");
const {
  createGroup,
  getUserGroups,
  addGroupMember,
  getGroupMembers,
  createExpense,
  getGroupExpenses,
  getGroupBalances,
} = require("../controllers/groupController");

const router = express.Router();

// Validation rules
const groupValidation = [
  body("group_name")
    .trim()
    .notEmpty()
    .withMessage("Group name is required")
    .isLength({ max: 100 })
    .withMessage("Group name cannot exceed 100 characters"),
];

const memberValidation = [
  body("email").trim().isEmail().withMessage("Enter a valid email"),
];

const expenseValidation = [
  body("title")
    .trim()
    .notEmpty()
    .withMessage("Expense title is required")
    .isLength({ max: 150 })
    .withMessage("Title cannot exceed 150 characters"),

  body("amount")
    .isDecimal({ decimal_digits: "0,2" })
    .withMessage("Enter a valid amount with up to 2 decimal places")
    .custom((value) => {
      const amount = Number(value);

      if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
        throw new Error(
          "Amount must be greater than 0 and within the allowed limit",
        );
      }

      return true;
    }),
];

// All group routes require authentication
router.use(authMiddleware);

// Group routes
router.post("/", groupValidation, createGroup);
router.get("/", getUserGroups);

// Member routes
router.post("/:groupId/members", memberValidation, addGroupMember);
router.get("/:groupId/members", getGroupMembers);

// Expense routes
router.post("/:groupId/expenses", expenseValidation, createExpense);
router.get("/:groupId/expenses", getGroupExpenses);
router.get("/:groupId/balances", getGroupBalances);

module.exports = router;
