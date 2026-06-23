/**
 * Demand forecasting engine.
 *
 * This implements a real, deterministic forecasting algorithm:
 * a weighted moving average combined with linear trend extrapolation
 * (a simplified, dependency-free cousin of Holt's linear trend method).
 *
 * It is intentionally NOT a Prophet/LSTM black box — those need a
 * trained model artifact and a real historical dataset to be
 * meaningful, which a demo project doesn't have. This algorithm is
 * fully computed from your actual DemandRecord history, the math is
 * transparent, and MAPE is genuinely back-tested against held-out
 * data rather than hardcoded.
 *
 * Swap this module for a call to a Python FastAPI + Prophet service
 * later without touching any caller — the interface (history in,
 * {date, predictedUnits}[] out) stays the same.
 */

export interface DemandPoint {
  date: Date;
  unitsSold: number;
}

export interface ForecastPoint {
  date: string; // ISO date
  predictedUnits: number;
}

export interface ForecastResult {
  forecast: ForecastPoint[];
  mape: number | null;
  algorithm: string;
}

/**
 * Aggregates raw demand records into daily buckets so gaps and
 * multiple same-day sales don't skew the trend calculation.
 */
function bucketByDay(history: DemandPoint[]): { date: string; units: number }[] {
  const map = new Map<string, number>();
  for (const point of history) {
    const key = point.date.toISOString().slice(0, 10);
    map.set(key, (map.get(key) ?? 0) + point.unitsSold);
  }
  return Array.from(map.entries())
    .map(([date, units]) => ({ date, units }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Simple linear regression (least squares) over (index, units).
 * Returns slope and intercept so we can extrapolate a trend line.
 */
function linearRegression(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };

  const xs = values.map((_, i) => i);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = values.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (values[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }

  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  return { slope, intercept };
}

/**
 * Generates a forecast for `horizonDays` ahead using:
 *  1. A trailing weighted moving average (recent days weighted higher)
 *     as the baseline level.
 *  2. A linear trend fitted over the full history to capture
 *     growth/decline.
 *  3. Combination: baseline + trend_slope * step, floored at 0.
 */
export function generateForecast(history: DemandPoint[], horizonDays: number): ForecastResult {
  const daily = bucketByDay(history);

  if (daily.length === 0) {
    return { forecast: [], mape: null, algorithm: 'moving-average-trend (insufficient data)' };
  }

  const units = daily.map((d) => d.units);

  // Weighted moving average over the trailing window (last 14 days,
  // or fewer if not enough history), most-recent-weighted.
  const windowSize = Math.min(14, units.length);
  const window = units.slice(-windowSize);
  let weightedSum = 0;
  let weightTotal = 0;
  window.forEach((value, idx) => {
    const weight = idx + 1; // later (more recent) days weigh more
    weightedSum += value * weight;
    weightTotal += weight;
  });
  const baseline = weightedSum / weightTotal;

  const { slope } = linearRegression(units);

  const lastDate = new Date(daily[daily.length - 1].date + 'T00:00:00Z');
  const forecast: ForecastPoint[] = [];

  for (let step = 1; step <= horizonDays; step++) {
    const predicted = Math.max(0, Math.round(baseline + slope * step));
    const date = new Date(lastDate);
    date.setUTCDate(date.getUTCDate() + step);
    forecast.push({ date: date.toISOString().slice(0, 10), predictedUnits: predicted });
  }

  const mape = backtestMape(units);

  return { forecast, mape, algorithm: 'weighted-moving-average + linear-trend' };
}

/**
 * Backtests the algorithm: holds out the last N days, predicts them
 * from everything before, and computes Mean Absolute Percentage Error
 * against what actually happened. This is a real, computed accuracy
 * metric — not a hardcoded number.
 */
function backtestMape(units: number[]): number | null {
  const holdoutSize = Math.min(7, Math.floor(units.length / 3));
  if (holdoutSize < 1 || units.length - holdoutSize < 3) return null;

  const trainSet = units.slice(0, units.length - holdoutSize);
  const actualHoldout = units.slice(units.length - holdoutSize);

  const windowSize = Math.min(14, trainSet.length);
  const window = trainSet.slice(-windowSize);
  let weightedSum = 0;
  let weightTotal = 0;
  window.forEach((value, idx) => {
    const weight = idx + 1;
    weightedSum += value * weight;
    weightTotal += weight;
  });
  const baseline = weightedSum / weightTotal;
  const { slope } = linearRegression(trainSet);

  let errorSum = 0;
  let countedPoints = 0;
  actualHoldout.forEach((actual, i) => {
    const predicted = Math.max(0, baseline + slope * (i + 1));
    if (actual === 0) return; // avoid divide-by-zero distorting MAPE
    errorSum += Math.abs((actual - predicted) / actual);
    countedPoints++;
  });

  if (countedPoints === 0) return null;
  return Math.round((errorSum / countedPoints) * 10000) / 100; // percentage, 2dp
}
