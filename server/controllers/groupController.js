const pool = require("../config/db");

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

    // 2. Automatically add creator as a group member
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

const addGroupMember = async (req, res) => {
  const { groupId } = req.params;
  const { email } = req.body;
  const requesterId = req.user.user_id;

  try {
    // 1. Check whether requester belongs to the group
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

    // 3. Check whether user is already a member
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

    // 4. Add new member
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

const getGroupMembers = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.user_id;

  try {
    // 1. Verify requester is a group member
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

module.exports = {
  createGroup,
  getUserGroups,
  addGroupMember,
  getGroupMembers,
};
