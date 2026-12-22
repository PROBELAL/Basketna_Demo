export function currentWeekEstimate(analysis, fallback) {
  if (!analysis) return fallback;
  return analysis.totals.find((row) => row.missing.length === 0)?.total ?? null;
}

export function replaceWeekPlan(week, plan) {
  return { ...week, plan, savedTotal: null, savedShop: null, todayTotal: undefined };
}
