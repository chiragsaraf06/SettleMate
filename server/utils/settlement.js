const simplifyDebts = (balances) => {
  if (!Array.isArray(balances)) {
    throw new Error("Balances must be an array");
  }

  const creditors = [];
  const debtors = [];

  let totalBalance = 0;

  for (const person of balances) {
    const balanceInRupees = Number(person.net_balance);

    if (!Number.isFinite(balanceInRupees)) {
      throw new Error("Invalid balance value");
    }

    // Convert rupees into integer paise
    const balance = Math.round(balanceInRupees * 100);

    totalBalance += balance;

    if (balance > 0) {
      creditors.push({
        user_id: person.user_id,
        name: person.name,
        amount: balance,
      });
    } else if (balance < 0) {
      debtors.push({
        user_id: person.user_id,
        name: person.name,
        amount: Math.abs(balance),
      });
    }
  }

  // Total credit and debt must match
  if (totalBalance !== 0) {
    throw new Error("Total balances must equal zero");
  }

  const transactions = [];

  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount);

    transactions.push({
      paid_by: debtors[i].user_id,
      paid_by_name: debtors[i].name,
      paid_to: creditors[j].user_id,
      paid_to_name: creditors[j].name,
      amount: (amount / 100).toFixed(2),
    });

    debtors[i].amount -= amount;
    creditors[j].amount -= amount;

    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }

  return transactions;
};

module.exports = simplifyDebts;
