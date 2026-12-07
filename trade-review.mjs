import {direction} from './agent-lab.mjs';
import {auditStrategy,riskProfile} from './agent-reports.mjs';

const freshness = 75 * 60000;
export const reviewKey = 'memecoin-trade-review-v1';

export function reviewTrade(coin, bars, variant, settings, now = Date.now()) {
  const last = bars.at(-1);
  const closeTime = last.t + 3600000;
  const signal = direction(bars,bars.length-1,variant.rules) ? 'Long' : 'Flat';
  const reasons = [];
  const audit=auditStrategy(bars,variant,settings);
  const risk=riskProfile(bars,variant,settings,audit);
  if (coin !== 'SOL') reasons.push('Der Swap-Dialog unterstützt diese Übergabe nur für SOL.');
  if (closeTime > now || now-closeTime > freshness) reasons.push('Das Stundensignal ist veraltet.');
  if (signal !== 'Long') reasons.push('Die Strategie zeigt aktuell Flat.');
  if (variant.test.trades.length < 10) reasons.push('Weniger als 10 geschlossene Trades im Test.');
  if (variant.windows.some(({result})=>result.net<=0)) reasons.push('Mindestens ein Testfenster ist nach Modellkosten nicht positiv.');
  if (variant.test.maxDrawdown >= 10) reasons.push('Der Test-Drawdown erreicht 10 %.');
  if (settings.fee <= 0 || settings.slippage <= 0) reasons.push('Gebühr und Slippage müssen im Szenario berücksichtigt sein.');
  for (const warning of [...audit.flags,...risk.alerts]) if (!reasons.includes(warning)) reasons.push(warning);
  return {auditVersion:2,coin,signal,closeTime,strategy:variant.name,drawdown:variant.test.maxDrawdown,
    count:variant.test.trades.length,net:variant.test.net,reasons};
}

export function currentReview(review, now = Date.now()) {
  return review?.auditVersion===2 && review.coin==='SOL' && review.signal==='Long' &&
    Number.isFinite(review.closeTime) && review.closeTime<=now &&
    now-review.closeTime<=freshness && Array.isArray(review.reasons) && review.reasons.length===0;
}
