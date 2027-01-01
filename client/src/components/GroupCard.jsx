import { useState } from "react";

function GroupCard({ groupName, members, totalExpense }) {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div>
      <h2>{groupName}</h2>
      <p>Members: {members}</p>
      <p>Total Expense: ₹{totalExpense}</p>

      <button onClick={() => setShowDetails(!showDetails)}>
        {showDetails ? "Hide Details" : "Show Details"}
      </button>

      {showDetails && <p>This is your {groupName} expense group.</p>}
    </div>
  );
}

export default GroupCard;
