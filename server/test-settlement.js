const assert = require("assert");
const simplifyDebts = require("./utils/settlement");

// Build users A, B, C... from a list of balances
const createBalances = (...balances) =>
  balances.map((net_balance, index) => ({
    user_id: index + 1,
    name: String.fromCharCode(65 + index),
    net_balance,
  }));

// Get only the transaction amounts
const getAmounts = (...balances) =>
  simplifyDebts(createBalances(...balances)).map(({ amount }) => amount);

// Test 1: Basic settlement
assert.deepStrictEqual(getAmounts("500.00", "-200.00", "-300.00"), [
  "200.00",
  "300.00",
]);

// Test 2: Everyone is already settled
assert.deepStrictEqual(getAmounts("0.00", "0.00"), []);

// Test 3: One creditor, multiple debtors
assert.deepStrictEqual(getAmounts("700.00", "-400.00", "-300.00"), [
  "400.00",
  "300.00",
]);

// Test 4: Decimal amounts and paise
assert.deepStrictEqual(getAmounts("10.01", "-3.34", "-6.67"), ["3.34", "6.67"]);

// Test 5: Multiple creditors and debtors
assert.deepStrictEqual(getAmounts("500.00", "300.00", "-400.00", "-400.00"), [
  "400.00",
  "100.00",
  "300.00",
]);

// Test 6: Invalid balances should throw an error
assert.throws(
  () => getAmounts("500.00", "-300.00"),
  /Total balances must equal zero/,
);

console.log("All 6 settlement tests passed!");
