const pool = require("../config/db");
const { validationResult } = require("express-validator");
const simplifyDebts = require("../utils/settlement");

/* ---------- Helpers ---------- */

// "db" can be the pool or a single connection (needed inside transactions)

// Is this user a member of the group?
const isGroupMember = async (db, groupId, userId) => {
  const [rows] = await db.execute(
    `SELECT group_id
     FROM group_members
     WHERE group_id = ? AND user_id = ?`,
    [groupId, userId],
  );

  return rows.length > 0;
};

// 403 response for non-members
const notMember = (res) =>
  res.status(403).json({
    success: false,
    message: "You are not a member of this group",
  });

// Log the real error, send a safe message to the client
const serverError = (res, label, error) => {
  console.error(`${label} error:`, error.message);

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
};

// Send 400 if route validation failed. Returns true if a response was sent.
const hasValidationErrors = (req, res) => {
  const errors = validationResult(req);

  if (errors.isEmpty()) return false;

  res.status(400).json({ success: false, errors: errors.array() });
  return true;
};

// Balance of each member:
// paid - own share + settlements sent - settlements received
// Positive = should receive money, negative = owes money
const calculateBalances = async (db, groupId) => {
  const [balances] = await db.execute(
    `SELECT
       gm.user_id,
       u.name,
       COALESCE(p.total_paid, 0.00) AS total_paid,
       COALESCE(s.total_share, 0.00) AS total_share,
       COALESCE(st.paid_as_debtor, 0.00) AS settlements_paid,
       COALESCE(st.paid_as_receiver, 0.00) AS settlements_received,
       CAST(
         COALESCE(p.total_paid, 0.00)
         - COALESCE(s.total_share, 0.00)
         + COALESCE(st.paid_as_debtor, 0.00)
         - COALESCE(st.paid_as_receiver, 0.00)
         AS DECIMAL(10,2)
       ) AS net_balance
     FROM group_members gm
     INNER JOIN users u
       ON gm.user_id = u.user_id

     -- Total expense amount paid by each user
     LEFT JOIN (
       SELECT paid_by, SUM(amount) AS total_paid
       FROM expenses
       WHERE group_id = ?
       GROUP BY paid_by
     ) p ON gm.user_id = p.paid_by

     -- Total share owed by each user
     LEFT JOIN (
       SELECT es.user_id, SUM(es.share_amount) AS total_share
       FROM expenses e
       INNER JOIN expense_splits es
         ON e.expense_id = es.expense_id
       WHERE e.group_id = ?
       GROUP BY es.user_id
     ) s ON gm.user_id = s.user_id

     -- Settlements already marked as PAID
     LEFT JOIN (
       SELECT
         user_id,
         SUM(paid_as_debtor) AS paid_as_debtor,
         SUM(paid_as_receiver) AS paid_as_receiver
       FROM (
         SELECT paid_by AS user_id,
                SUM(amount) AS paid_as_debtor,
                0.00 AS paid_as_receiver
         FROM settlements
         WHERE group_id = ? AND status = 'PAID'
         GROUP BY paid_by

         UNION ALL

         SELECT paid_to AS user_id,
                0.00 AS paid_as_debtor,
                SUM(amount) AS paid_as_receiver
         FROM settlements
         WHERE group_id = ? AND status = 'PAID'
         GROUP BY paid_to
       ) settlement_totals
       GROUP BY user_id
     ) st ON gm.user_id = st.user_id

     WHERE gm.group_id = ?
     ORDER BY gm.user_id`,
    [groupId, groupId, groupId, groupId, groupId],
  );

  return balances;
};

// All unpaid settlements of a group
const findPendingSettlements = async (db, groupId) => {
  const [settlements] = await db.execute(
    `SELECT
       s.settlement_id,

       -- Display payer name along with their user ID
       CONCAT(payer.name, '(', s.paid_by, ')') AS paid_by,

       -- Display receiver name along with their user ID
       CONCAT(receiver.name, '(', s.paid_to, ')') AS paid_to,

       s.amount,
       s.status,

       -- Format creation date as DD-MM-YYYY HH:MM:SS
       DATE_FORMAT(
         s.created_at,
         '%d-%m-%Y %H:%i:%s'
       ) AS created_at

     FROM settlements s

     INNER JOIN users payer
       ON s.paid_by = payer.user_id

     INNER JOIN users receiver
       ON s.paid_to = receiver.user_id

     WHERE s.group_id = ?
       AND s.status = 'PENDING'

     ORDER BY s.settlement_id`,
    [groupId],
  );

  return settlements;
};

/* ---------- Groups ---------- */

// Create a group and add the creator as its first member
const createGroup = async (req, res) => {
  if (hasValidationErrors(req, res)) return;

  const groupName = req.body.group_name.trim();
  const userId = req.user.user_id;
  let connection;

  try {
    // Transaction: both inserts succeed or both fail
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [result] = await connection.execute(
      `INSERT INTO expense_groups (group_name, created_by)
       VALUES (?, ?)`,
      [groupName, userId],
    );

    const groupId = result.insertId;

    await connection.execute(
      `INSERT INTO group_members (group_id, user_id)
       VALUES (?, ?)`,
      [groupId, userId],
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: "Group created successfully",
      group: { group_id: groupId, group_name: groupName, created_by: userId },
    });
  } catch (error) {
    if (connection) await connection.rollback();
    return serverError(res, "Create group", error);
  } finally {
    if (connection) connection.release();
  }
};

// List groups of the logged-in user
const getUserGroups = async (req, res) => {
  try {
    const [groups] = await pool.execute(
      `SELECT eg.group_id, eg.group_name, eg.created_by, eg.created_at
       FROM expense_groups eg
       INNER JOIN group_members gm
         ON eg.group_id = gm.group_id
       WHERE gm.user_id = ?
       ORDER BY eg.created_at DESC`,
      [req.user.user_id],
    );

    return res
      .status(200)
      .json({ success: true, count: groups.length, groups });
  } catch (error) {
    return serverError(res, "Get groups", error);
  }
};

/* ---------- Members ---------- */

// Add a registered user to the group by email
const addGroupMember = async (req, res) => {
  if (hasValidationErrors(req, res)) return;

  const { groupId } = req.params;
  const email = req.body.email.trim().toLowerCase();

  try {
    // Only members can add others
    if (!(await isGroupMember(pool, groupId, req.user.user_id))) {
      return notMember(res);
    }

    const [users] = await pool.execute(
      `SELECT user_id, name, email
       FROM users
       WHERE email = ?`,
      [email],
    );

    if (users.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const newMember = users[0];

    if (await isGroupMember(pool, groupId, newMember.user_id)) {
      return res.status(409).json({
        success: false,
        message: "User is already a group member",
      });
    }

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
    return serverError(res, "Add member", error);
  }
};

// List members of a group
const getGroupMembers = async (req, res) => {
  const { groupId } = req.params;

  try {
    if (!(await isGroupMember(pool, groupId, req.user.user_id))) {
      return notMember(res);
    }

    const [members] = await pool.execute(
      `SELECT u.user_id, u.name, u.email, gm.joined_at
       FROM group_members gm
       INNER JOIN users u
         ON gm.user_id = u.user_id
       WHERE gm.group_id = ?
       ORDER BY gm.joined_at ASC`,
      [groupId],
    );

    return res
      .status(200)
      .json({ success: true, count: members.length, members });
  } catch (error) {
    return serverError(res, "Get group members", error);
  }
};

/* ---------- Expenses ---------- */

// Create an expense paid by the logged-in user and split it equally
const createExpense = async (req, res) => {
  if (hasValidationErrors(req, res)) return;

  const { groupId } = req.params;
  const { amount } = req.body;
  const title = req.body.title.trim();
  const paidBy = req.user.user_id;
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    if (!(await isGroupMember(connection, groupId, paidBy))) {
      await connection.rollback();
      return notMember(res);
    }

    const [members] = await connection.execute(
      `SELECT user_id
       FROM group_members
       WHERE group_id = ?
       ORDER BY user_id ASC`,
      [groupId],
    );

    // Work in integer paise to avoid floating-point errors
    const [rupees, paise = ""] = amount.toString().split(".");
    const totalPaise = Number(rupees) * 100 + Number(paise.padEnd(2, "0"));

    const memberCount = members.length;
    const baseShare = Math.floor(totalPaise / memberCount);
    const remainder = totalPaise % memberCount; // leftover paise

    const [result] = await connection.execute(
      `INSERT INTO expenses (group_id, paid_by, title, amount)
       VALUES (?, ?, ?, ?)`,
      [groupId, paidBy, title, amount],
    );

    const expenseId = result.insertId;

    // The first "remainder" members pay 1 extra paisa
    for (let i = 0; i < memberCount; i++) {
      const sharePaise = baseShare + (i < remainder ? 1 : 0);

      await connection.execute(
        `INSERT INTO expense_splits (expense_id, user_id, share_amount)
         VALUES (?, ?, ?)`,
        [expenseId, members[i].user_id, (sharePaise / 100).toFixed(2)],
      );
    }

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: "Expense created successfully",
      expense: {
        expense_id: expenseId,
        group_id: Number(groupId),
        title,
        amount,
        paid_by: paidBy,
        member_count: memberCount,
      },
    });
  } catch (error) {
    if (connection) await connection.rollback();
    return serverError(res, "Create expense", error);
  } finally {
    if (connection) connection.release();
  }
};

// List expenses of a group, newest first
const getGroupExpenses = async (req, res) => {
  const { groupId } = req.params;

  try {
    if (!(await isGroupMember(pool, groupId, req.user.user_id))) {
      return notMember(res);
    }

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

    return res
      .status(200)
      .json({ success: true, count: expenses.length, expenses });
  } catch (error) {
    return serverError(res, "Get group expenses", error);
  }
};

/* ---------- Balances and settlements ---------- */

// Balance summary of all members
const getGroupBalances = async (req, res) => {
  const { groupId } = req.params;

  try {
    if (!(await isGroupMember(pool, groupId, req.user.user_id))) {
      return notMember(res);
    }

    const balances = await calculateBalances(pool, groupId);

    return res
      .status(200)
      .json({ success: true, count: balances.length, balances });
  } catch (error) {
    return serverError(res, "Get group balances", error);
  }
};

// Suggest who should pay whom, and save it as PENDING
const createGroupSettlements = async (req, res) => {
  const { groupId } = req.params;
  let connection;

  try {
    connection = await pool.getConnection();

    if (!(await isGroupMember(connection, groupId, req.user.user_id))) {
      return notMember(res);
    }

    // Don't create duplicates while old ones are unpaid
    const pending = await findPendingSettlements(connection, groupId);

    if (pending.length > 0) {
      return res.status(200).json({
        success: true,
        message: "Existing pending settlements returned",
        count: pending.length,
        settlements: pending,
      });
    }

    const balances = await calculateBalances(connection, groupId);
    const suggestions = simplifyDebts(balances);

    if (suggestions.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Group is already settled",
        count: 0,
        settlements: [],
      });
    }

    // Save all suggestions or none
    await connection.beginTransaction();

    for (const { paid_by, paid_to, amount } of suggestions) {
      await connection.execute(
        `INSERT INTO settlements (group_id, paid_by, paid_to, amount, status)
         VALUES (?, ?, ?, ?, 'PENDING')`,
        [groupId, paid_by, paid_to, amount],
      );
    }

    await connection.commit();

    // Fetch saved settlements with formatted user names and creation timestamps
    const settlements = await findPendingSettlements(connection, groupId);

    return res.status(201).json({
      success: true,
      message: "Settlement suggestions generated successfully",
      count: settlements.length,
      settlements,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    return serverError(res, "Create group settlements", error);
  } finally {
    if (connection) connection.release();
  }
};

// Get all settlements of a group
const getGroupSettlements = async (req, res) => {
  const { groupId } = req.params;
  let connection;

  try {
    connection = await pool.getConnection();

    // 1. Verify that the requester belongs to the group
    if (!(await isGroupMember(connection, groupId, req.user.user_id))) {
      return notMember(res);
    }

    // 2. Fetch all settlements with readable user and group details
    const [settlements] = await connection.execute(
      `SELECT
         s.settlement_id,

         CONCAT(eg.group_name, '_', s.group_id)
           AS group_name_group_id,

         CONCAT(payer.name, '(', s.paid_by, ')')
           AS paid_by,

         CONCAT(receiver.name, '(', s.paid_to, ')')
           AS paid_to,

         s.amount,
         s.status,

         DATE_FORMAT(
           s.paid_at,
           '%d/%m/%Y %H:%i:%s'
         ) AS paid_at

       FROM settlements s

       INNER JOIN expense_groups eg
         ON s.group_id = eg.group_id

       INNER JOIN users payer
         ON s.paid_by = payer.user_id

       INNER JOIN users receiver
         ON s.paid_to = receiver.user_id

       WHERE s.group_id = ?

       ORDER BY s.settlement_id DESC`,
      [groupId],
    );

    return res.status(200).json({
      success: true,
      count: settlements.length,
      settlements,
    });
  } catch (error) {
    return serverError(res, "Get group settlements", error);
  } finally {
    if (connection) connection.release();
  }
};

// Mark a settlement as PAID (only the payer can do this)
const markSettlementAsPaid = async (req, res) => {
  const { groupId, settlementId } = req.params;
  const userId = req.user.user_id;

  try {
    if (!(await isGroupMember(pool, groupId, userId))) {
      return notMember(res);
    }

    const [rows] = await pool.execute(
      `SELECT paid_by, status
       FROM settlements
       WHERE settlement_id = ? AND group_id = ?`,
      [settlementId, groupId],
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Settlement not found",
      });
    }

    const settlement = rows[0];

    if (Number(settlement.paid_by) !== Number(userId)) {
      return res.status(403).json({
        success: false,
        message: "Only the payer can mark this settlement as paid",
      });
    }

    if (settlement.status === "PAID") {
      return res.status(409).json({
        success: false,
        message: "This settlement is already marked as paid",
      });
    }

    // "status = 'PENDING'" blocks a double update from parallel requests
    const [result] = await pool.execute(
      `UPDATE settlements
       SET status = 'PAID', paid_at = UTC_TIMESTAMP()
       WHERE settlement_id = ?
         AND group_id = ?
         AND paid_by = ?
         AND status = 'PENDING'`,
      [settlementId, groupId, userId],
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        success: false,
        message: "Settlement status has already changed",
      });
    }

    // Return the updated record with readable names
    const [updated] = await pool.execute(
      `SELECT
         s.settlement_id,
         CONCAT(eg.group_name, '_', s.group_id) AS group_name_group_id,
         CONCAT(payer.name, '(', s.paid_by, ')') AS paid_by,
         CONCAT(receiver.name, '(', s.paid_to, ')') AS paid_to,
         s.amount,
         s.status,
         DATE_FORMAT(s.paid_at, '%d/%m/%Y %H:%i:%s') AS paid_at
       FROM settlements s
       INNER JOIN expense_groups eg
         ON s.group_id = eg.group_id
       INNER JOIN users payer
         ON s.paid_by = payer.user_id
       INNER JOIN users receiver
         ON s.paid_to = receiver.user_id
       WHERE s.settlement_id = ?`,
      [settlementId],
    );

    return res.status(200).json({
      success: true,
      message: "Settlement marked as paid successfully",
      settlement: updated[0],
    });
  } catch (error) {
    return serverError(res, "Mark settlement as paid", error);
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
  createGroupSettlements,
  getGroupSettlements,
  markSettlementAsPaid,
};
