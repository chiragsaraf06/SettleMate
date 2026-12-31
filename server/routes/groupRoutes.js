// groupRoutes - base path is set in server.js with app.use()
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
  createGroupSettlements,
  markSettlementAsPaid,
  getGroupSettlements,
} = require("../controllers/groupController");

const router = express.Router();

// Validation rules
// These only record errors; the controller checks them with validationResult()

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

      // 99999999.99 is the maximum for DECIMAL(10,2)
      if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
        throw new Error(
          "Amount must be greater than 0 and within the allowed limit",
        );
      }

      return true;
    }),
];

//Authentication
// Applies to every route below; sets req.user
router.use(authMiddleware);

//Groups
router.post("/", groupValidation, createGroup); // Create a group
router.get("/", getUserGroups); // List my groups

//Members
router.post("/:groupId/members", memberValidation, addGroupMember); // Add by email
router.get("/:groupId/members", getGroupMembers); // List members

//Expenses
router.post("/:groupId/expenses", expenseValidation, createExpense); // Add and split
router.get("/:groupId/expenses", getGroupExpenses); // List expenses

//Balances
router.get("/:groupId/balances", getGroupBalances); // Who owes / is owed

//Settlements
router.post("/:groupId/settlements", createGroupSettlements); // Generate suggestions
router.patch("/:groupId/settlements/:settlementId/paid", markSettlementAsPaid); // Mark paid
router.get("/:groupId/settlements", getGroupSettlements);

module.exports = router;
