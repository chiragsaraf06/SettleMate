import { useState } from "react";

function CreateGroup({ onAddGroup }) {
  const [groupName, setGroupName] = useState("");
  const [memberCount, setMemberCount] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();

    if (!groupName.trim() || Number(memberCount) < 1) {
      alert("Please enter valid group details");
      return;
    }

    const newGroup = {
      id: Date.now(),
      groupName: groupName.trim(),
      members: Number(memberCount),
      totalExpense: 0,
    };

    onAddGroup(newGroup);

    setGroupName("");
    setMemberCount("");
  };

  return (
    <form onSubmit={handleSubmit}>
      <h2>Create New Group</h2>

      <input
        type="text"
        placeholder="Enter group name"
        value={groupName}
        onChange={(event) => setGroupName(event.target.value)}
      />

      <input
        type="number"
        placeholder="Number of members"
        min="1"
        value={memberCount}
        onChange={(event) => setMemberCount(event.target.value)}
      />

      <button type="submit">Create Group</button>
    </form>
  );
}

export default CreateGroup;
