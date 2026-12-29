const pool = require("../config/db");
const { validationResult } = require("express-validator");

// Create a new group
const createGroup = async (req, res) => {
  const { group_name } = req.body;
  const userId = req.user.user_id;

  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // 1. Create the group
    const [groupResult] = await connection.execute(
      `INSERT INTO expense_groups (group_name, created_by)
       VALUES (?, ?)`,
      [group_name.trim(), userId],
    );

    const groupId = groupResult.insertId;

    // 2. Add the creator as a group member
    await connection.execute(
      `INSERT INTO group_members (group_id, user_id)
       VALUES (?, ?)`,
      [groupId, userId],
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: "Group created successfully",
      group: {
        group_id: groupId,
        group_name: group_name.trim(),
        created_by: userId,
      },
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("Create group error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// Get all groups of the logged-in user
const getUserGroups = async (req, res) => {
  const userId = req.user.user_id;

  try {
    const [groups] = await pool.execute(
      `SELECT
         eg.group_id,
         eg.group_name,
         eg.created_by,
         eg.created_at
       FROM expense_groups eg
       INNER JOIN group_members gm
         ON eg.group_id = gm.group_id
       WHERE gm.user_id = ?
       ORDER BY eg.created_at DESC`,
      [userId],
    );

    return res.status(200).json({
      success: true,
      count: groups.length,
      groups,
    });
  } catch (error) {
    console.error("Get groups error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Add a member to a group
const addGroupMember = async (req, res) => {
  const { groupId } = req.params;
  const { email } = req.body;
  const requesterId = req.user.user_id;

  try {
    // 1. Check whether the requester belongs to the group
    const [membership] = await pool.execute(
      `SELECT group_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, requesterId],
    );

    if (membership.length === 0) {
      return res.status(403).json({
        success: false,
        message: "You are not a member of this group",
      });
    }

    // 2. Find the user by email
    const [users] = await pool.execute(
      `SELECT user_id, name, email
       FROM users
       WHERE email = ?`,
      [email.trim().toLowerCase()],
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const newMember = users[0];

    // 3. Check whether the user is already a member
    const [existingMember] = await pool.execute(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, newMember.user_id],
    );

    if (existingMember.length > 0) {
      return res.status(409).json({
        success: false,
        message: "User is already a group member",
      });
    }

    // 4. Add the new member
    await pool.execute(
      `INSERT INTO group_members (group_id, user_id)
       VALUES (?, ?)`,
      [groupId, newMember.user_id],
    );

    return res.status(201).json({
      success: true,
      message: "Member added successfully",
      member: newMember,
    });
  } catch (error) {
    console.error("Add member error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get all members of a group
const getGroupMembers = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.user_id;

  try {
    // 1. Verify the requester is a group member
    const [membership] = await pool.execute(
      `SELECT group_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, userId],
    );

    if (membership.length === 0) {
      return res.status(403).json({
        success: false,
        message: "You are not a member of this group",
      });
    }

    // 2. Fetch all group members
    const [members] = await pool.execute(
      `SELECT
         u.user_id,
         u.name,
         u.email,
         gm.joined_at
       FROM group_members gm
       INNER JOIN users u
         ON gm.user_id = u.user_id
       WHERE gm.group_id = ?
       ORDER BY gm.joined_at ASC`,
      [groupId],
    );

    return res.status(200).json({
      success: true,
      count: members.length,
      members,
    });
  } catch (error) {
    console.error("Get group members error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Create an expense and split it equally
const createExpense = async (req, res) => {
  const { groupId } = req.params;
  const { title, amount } = req.body;
  const paidBy = req.user.user_id;

  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      errors: errors.array(),
    });
  }
  let connection;

  try {
    // 1. Start a database transaction
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // 2. Verify the logged-in user belongs to the group
    const [membership] = await connection.execute(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, paidBy],
    );

    if (membership.length === 0) {
      await connection.rollback();

      return res.status(403).json({
        success: false,
        message: "You are not a member of this group",
      });
    }

    // 3. Fetch all group members
    const [members] = await connection.execute(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ?
       ORDER BY user_id ASC`,
      [groupId],
    );

    // 4. Convert the amount into integer paise
    const [rupees, paise = ""] = amount.toString().split(".");
    const totalPaise = Number(rupees) * 100 + Number(paise.padEnd(2, "0"));

    // 5. Calculate equal shares
    const memberCount = members.length;
    const baseShare = Math.floor(totalPaise / memberCount);
    const remainder = totalPaise % memberCount;

    // 6. Create the expense
    const [expenseResult] = await connection.execute(
      `INSERT INTO expenses (group_id, paid_by, title, amount)
       VALUES (?, ?, ?, ?)`,
      [groupId, paidBy, title.trim(), amount],
    );

    const expenseId = expenseResult.insertId;

    // 7. Create the expense splits
    for (let i = 0; i < memberCount; i++) {
      const sharePaise = baseShare + (i < remainder ? 1 : 0);
      const shareAmount = (sharePaise / 100).toFixed(2);

      await connection.execute(
        `INSERT INTO expense_splits (expense_id, user_id, share_amount)
         VALUES (?, ?, ?)`,
        [expenseId, members[i].user_id, shareAmount],
      );
    }

    // 8. Save all database changes
    await connection.commit();

    return res.status(201).json({
      success: true,
      message: "Expense created successfully",
      expense: {
        expense_id: expenseId,
        group_id: Number(groupId),
        title: title.trim(),
        amount,
        paid_by: paidBy,
        member_count: memberCount,
      },
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("Create expense error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// Get all expenses of a group
const getGroupExpenses = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.user_id;

  try {
    // 1. Verify the requester belongs to the group
    const [membership] = await pool.execute(
      `SELECT group_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, userId],
    );

    if (membership.length === 0) {
      return res.status(403).json({
        success: false,
        message: "You are not a member of this group",
      });
    }

    // 2. Fetch all expenses of the group
    const [expenses] = await pool.execute(
      `SELECT
         e.expense_id,
         e.group_id,
         eg.group_name,
         e.title,
         e.amount,
         e.paid_by,
         u.name AS paid_by_name,
         e.created_at
       FROM expenses e
       INNER JOIN expense_groups eg
         ON e.group_id = eg.group_id
       INNER JOIN users u
         ON e.paid_by = u.user_id
       WHERE e.group_id = ?
       ORDER BY e.created_at DESC`,
      [groupId],
    );

    return res.status(200).json({
      success: true,
      count: expenses.length,
      expenses,
    });
  } catch (error) {
    console.error("Get group expenses error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get balance summary of all members in a group
const getGroupBalances = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.user_id;

  try {
    // 1. Verify the requester belongs to the group
    const [membership] = await pool.execute(
      `SELECT group_id
       FROM group_members
       WHERE group_id = ? AND user_id = ?`,
      [groupId, userId],
    );

    if (membership.length === 0) {
      return res.status(403).json({
        success: false,
        message: "You are not a member of this group",
      });
    }

    // 2. Calculate total paid, total share and net balance
    const [balances] = await pool.execute(
      `SELECT
         gm.user_id,
         u.name,

         COALESCE(p.total_paid, 0.00) AS total_paid,

         COALESCE(s.total_share, 0.00) AS total_share,

         CAST(
           COALESCE(p.total_paid, 0.00) -
           COALESCE(s.total_share, 0.00)
           AS DECIMAL(10,2)
         ) AS net_balance

       FROM group_members gm

       INNER JOIN users u
         ON gm.user_id = u.user_id

       LEFT JOIN (
         SELECT paid_by, SUM(amount) AS total_paid
         FROM expenses
         WHERE group_id = ?
         GROUP BY paid_by
       ) p
         ON gm.user_id = p.paid_by

       LEFT JOIN (
         SELECT es.user_id, SUM(es.share_amount) AS total_share
         FROM expenses e
         INNER JOIN expense_splits es
           ON e.expense_id = es.expense_id
         WHERE e.group_id = ?
         GROUP BY es.user_id
       ) s
         ON gm.user_id = s.user_id

       WHERE gm.group_id = ?
       ORDER BY gm.user_id`,
      [groupId, groupId, groupId],
    );

    return res.status(200).json({
      success: true,
      count: balances.length,
      balances,
    });
  } catch (error) {
    console.error("Get group balances error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  createGroup,
  getUserGroups,
  addGroupMember,
  getGroupMembers,
  createExpense,
  getGroupExpenses,
  getGroupBalances,
};
