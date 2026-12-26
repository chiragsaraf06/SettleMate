const express = require("express");
const { body } = require("express-validator");

const authMiddleware = require("../middleware/authMiddleware");
const {
  createGroup,
  getUserGroups,
  addGroupMember,
  getGroupMembers,
} = require("../controllers/groupController");

const router = express.Router();

const groupValidation = [
  body("group_name")
    .trim()
    .notEmpty()
    .withMessage("Group name is required")
    .isLength({ max: 100 })
    .withMessage("Group name cannot exceed 100 characters"),
];

// All group routes require authentication
router.use(authMiddleware);

router.post("/", groupValidation, createGroup);
router.get("/", getUserGroups);
router.post(
  "/:groupId/members",
  [body("email").trim().isEmail().withMessage("Enter a valid email")],
  addGroupMember,
);
router.get("/:groupId/members", getGroupMembers);

module.exports = router;
