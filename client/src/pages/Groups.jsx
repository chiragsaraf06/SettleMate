import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import GroupCard from "../components/GroupCard";
import CreateGroup from "../components/CreateGroup";
import { apiRequest } from "../services/api";

function Groups() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const data = await apiRequest("/api/groups");

        setGroups(data.groups);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchGroups();
  }, []);

  const addGroup = async (newGroup) => {
    try {
      const data = await apiRequest("/api/groups", {
        method: "POST",
        body: JSON.stringify({
          group_name: newGroup.groupName,
        }),
      });

      setGroups((previousGroups) => [data.group, ...previousGroups]);
    } catch (err) {
      setError(err.message);
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    navigate("/login");
  };

  if (loading) return <p>Loading groups...</p>;

  return (
    <div>
      <h1>SettleMate - My Groups</h1>

      <button onClick={logout}>Logout</button>

      <CreateGroup onAddGroup={addGroup} />

      {error && <p>{error}</p>}

      <h2>My Groups</h2>

      {groups.map((group) => (
        <GroupCard
          key={group.group_id}
          groupName={group.group_name}
          members={group.member_count ?? "—"}
          totalExpense={group.total_expense ?? "—"}
        />
      ))}
    </div>
  );
}

export default Groups;
