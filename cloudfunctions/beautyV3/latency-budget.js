// Reserve 3s of the 40s user wait for submission, delivery and display.
// The 45s platform limit leaves time for settlement after a dependency stalls.
const GENERATION_BUDGET_MS = 37000;
function createBudget(milliseconds = GENERATION_BUDGET_MS) {
  const expiresAt = Date.now() + milliseconds;
  const remaining = () => Math.max(0, expiresAt - Date.now());
  const timeout = () => new Error("本次生成超过等待时限，请稍后重试");
  const run = (operation, onLate) => {
    const ms = remaining();
    if (!ms) return Promise.reject(timeout());
    let timer, expired = false;
    const pending = Promise.resolve().then(operation).then(value => {
      if (expired || !remaining()) {
        if (onLate) Promise.resolve().then(() => onLate(value)).catch(() => {});
        throw timeout();
      }
      return value;
    });
    return Promise.race([pending, new Promise((_, reject) => {
      timer = setTimeout(() => {expired = true; reject(timeout());}, ms);
    })]).finally(() => clearTimeout(timer));
  };
  return {remaining, run};
}
module.exports = {createBudget, GENERATION_BUDGET_MS};
