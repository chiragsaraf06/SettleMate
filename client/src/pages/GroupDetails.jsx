import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { apiRequest } from "../services/api";
import { formatDate } from "../utils/formatDate";

/* ---------- Helpers ---------- */

function formatAmount(value) {
  return `₹${Number(value || 0).toFixed(2)}`;
}

const getBalanceStatus = (value) => {
  const balance = Number(value);

  if (balance > 0) return "Will receive";
  if (balance < 0) return "Owes";
  return "Settled";
};

const getLoggedInUserId = () => {
  try {
    const token = localStorage.getItem("token");

    if (!token) return null;

    const payload = token.split(".")[1];
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");

    const decoded = JSON.parse(
      atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
    );

    return decoded.user_id ?? null;
  } catch {
    return null;
  }
};

function GroupDetails() {
  const { groupId } = useParams();
  const currentUserId = getLoggedInUserId();

  /* ---------- State ---------- */

  // Group data
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [settlements, setSettlements] = useState([]);

  // Expense form
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");

  // UI status
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [generatingSettlements, setGeneratingSettlements] = useState(false);

  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  /* ---------- Data fetching ---------- */

  const fetchGroupDetails = useCallback(async () => {
    const [membersData, expensesData, balancesData, settlementsData] =
      await Promise.all([
        apiRequest(`/api/groups/${groupId}/members`),
        apiRequest(`/api/groups/${groupId}/expenses`),
        apiRequest(`/api/groups/${groupId}/balances`),
        apiRequest(`/api/groups/${groupId}/settlements`),
      ]);

    setMembers(membersData.members);
    setExpenses(expensesData.expenses);
    setBalances(balancesData.balances);
    setSettlements(settlementsData.settlements);
  }, [groupId]);

  useEffect(() => {
    const loadGroupDetails = async () => {
      try {
        setLoading(true);
        setError("");
        await fetchGroupDetails();
      } catch (err) {
        setError(err.message || "Failed to load group details.");
      } finally {
        setLoading(false);
      }
    };

    loadGroupDetails();
  }, [fetchGroupDetails]);

  /* ---------- Event handlers ---------- */

  // Add expense
  const handleAddExpense = async (event) => {
    event.preventDefault();

    setError("");
    setActionMessage("");
    setSubmitting(true);

    try {
      await apiRequest(`/api/groups/${groupId}/expenses`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          amount,
        }),
      });

      setTitle("");
      setAmount("");

      await fetchGroupDetails();

      setActionMessage("Expense added successfully!");
    } catch (err) {
      setError(err.message || "Failed to add expense.");
    } finally {
      setSubmitting(false);
    }
  };

  // Mark settlement as paid
  const handleMarkAsPaid = async (settlementId) => {
    setError("");
    setActionMessage("");

    try {
      await apiRequest(
        `/api/groups/${groupId}/settlements/${settlementId}/paid`,
        {
          method: "PATCH",
        },
      );

      await fetchGroupDetails();

      setActionMessage("Settlement marked as paid successfully!");
    } catch (err) {
      setError(err.message || "Failed to mark settlement as paid.");
    }
  };

  // Generate settlement suggestions
  const handleGenerateSettlements = async () => {
    setError("");
    setActionMessage("");
    setGeneratingSettlements(true);

    try {
      const data = await apiRequest(`/api/groups/${groupId}/settlements`, {
        method: "POST",
      });

      await fetchGroupDetails();

      setActionMessage(
        data.message || "Settlement suggestions processed successfully.",
      );
    } catch (err) {
      setError(err.message || "Failed to generate settlements.");
    } finally {
      setGeneratingSettlements(false);
    }
  };

  /* ---------- Loading and error screens ---------- */

  if (loading) {
    return <p>Loading group details...</p>;
  }

  if (error && members.length === 0 && expenses.length === 0) {
    return (
      <main>
        <Link to="/groups">← Back to Groups</Link>
        <p role="alert">{error}</p>
      </main>
    );
  }

  /* ---------- Page ---------- */

  return (
    <main>
      <Link to="/groups">← Back to Groups</Link>

      <header>
        <h1>Group Details</h1>
        <p>Group ID: {groupId}</p>
      </header>

      <hr />

      {/* Members */}
      <section>
        <h2>Group Members ({members.length})</h2>

        {members.length === 0 ? (
          <p>No members found.</p>
        ) : (
          <ul>
            {members.map((member) => (
              <li key={member.user_id}>
                <strong>{member.name}</strong> ({member.email})
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr />

      {/* Add expense */}
      <section>
        <h2>Add Expense</h2>

        <form onSubmit={handleAddExpense}>
          <div>
            <label htmlFor="expense-title">Expense Title</label>
            <br />
            <input
              id="expense-title"
              type="text"
              placeholder="e.g. Dinner"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={150}
              required
            />
          </div>

          <br />

          <div>
            <label htmlFor="expense-amount">Amount (₹)</label>
            <br />
            <input
              id="expense-amount"
              type="number"
              placeholder="e.g. 500"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              min="0.01"
              max="99999999.99"
              step="0.01"
              required
            />
          </div>

          <br />

          <button type="submit" disabled={submitting}>
            {submitting ? "Adding Expense..." : "Add Expense"}
          </button>
        </form>
      </section>

      <hr />

      {/* Expenses */}
      <section>
        <h2>Expenses ({expenses.length})</h2>

        {expenses.length === 0 ? (
          <p>No expenses added yet.</p>
        ) : (
          <ul>
            {expenses.map((expense) => (
              <li key={expense.expense_id}>
                <p>
                  <strong>{expense.title}</strong> —{" "}
                  {formatAmount(expense.amount)}
                </p>
                <p>Paid by: {expense.paid_by_name}</p>
                <p>Date: {formatDate(expense.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr />

      {/* Balances */}
      <section>
        <h2>Group Balances</h2>

        {balances.length === 0 ? (
          <p>No balance information available.</p>
        ) : (
          <ul>
            {balances.map((balance) => (
              <li key={balance.user_id}>
                <strong>{balance.name}</strong> —{" "}
                {formatAmount(balance.net_balance)} (
                {getBalanceStatus(balance.net_balance)})
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr />

      {/* Settlements */}
      <section>
        <h2>Settlements ({settlements.length})</h2>

        <button
          type="button"
          onClick={handleGenerateSettlements}
          disabled={generatingSettlements || expenses.length === 0}
        >
          {generatingSettlements
            ? "Generating..."
            : "Generate Settlement Suggestions"}
        </button>

        {settlements.length === 0 ? (
          <p>No settlements found.</p>
        ) : (
          <ul>
            {settlements.map((settlement) => (
              <li key={settlement.settlement_id}>
                <p>
                  <strong>{settlement.paid_by}</strong> pays{" "}
                  <strong>{settlement.paid_to}</strong> —{" "}
                  {formatAmount(settlement.amount)}
                </p>

                <p>Status: {settlement.status}</p>

                {settlement.paid_at && (
                  <p>Paid at: {formatDate(settlement.paid_at)}</p>
                )}

                {settlement.status === "PENDING" &&
                  currentUserId !== null &&
                  Number(settlement.paid_by.match(/\((\d+)\)$/)?.[1]) ===
                    Number(currentUserId) && (
                    <button
                      type="button"
                      onClick={() => handleMarkAsPaid(settlement.settlement_id)}
                    >
                      Mark as Paid
                    </button>
                  )}
              </li>
            ))}
          </ul>
        )}

        {actionMessage && <p role="status">{actionMessage}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}

export default GroupDetails;
