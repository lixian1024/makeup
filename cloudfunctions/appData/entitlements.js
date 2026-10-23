const PLANS = {
  free: { planCode: "free", monthlyAnalysisLimit: 3, templateAccess: "free", tutorialParts: 3 },
  member_monthly: { planCode: "member_monthly", monthlyAnalysisLimit: 30, templateAccess: "member", tutorialParts: 10 }
};

function monthKey(date) {
  const value = date || new Date();
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}`;
}

function activeMembership(record, timestamp) {
  if (!record || record.status !== "active" || record.planCode !== "member_monthly") return false;
  const expires = record.expiresAt ? new Date(record.expiresAt).getTime() : 0;
  return expires > (timestamp || Date.now());
}

function planFor(record, timestamp) {
  return activeMembership(record, timestamp) ? PLANS.member_monthly : PLANS.free;
}

module.exports = { PLANS, activeMembership, monthKey, planFor };
