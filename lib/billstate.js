// One answer, used everywhere, to "what has this deal been invoiced, what's paid, what's still owed" (Harsh, Dec 24:
// "all the systems should know what's going on". SpeakOn x Chris: the invoicer knew $950 of $1,900 was still owed,
// the invoice guard compared $950 to the whole $1,900, and Deal Memory wrote "no balance is due"). Pure.
export function billState(deal = {}) {
  const list = String(deal.stripeInvoices || '').split(/\n|<br\s*\/?>/i).map((l) => l.split('|').map((x) => x.trim()))
    .filter((a) => a[0] && a[1]).map(([part, id, status, amount]) => ({ part, id, status: (status || 'draft').toLowerCase(), amount: Number(amount) || 0 }))
    .filter((x) => x.status !== 'void');
  const fee = Number(deal.finalRate) || 0;
  const paid = list.filter((x) => x.status === 'paid').reduce((n, x) => n + x.amount, 0);
  const billed = list.reduce((n, x) => n + x.amount, 0);
  const sent = list.filter((x) => x.status !== 'draft').reduce((n, x) => n + x.amount, 0);
  return { list, fee, paid, billed, owedAfterPaid: Math.max(0, fee - paid), notYetSent: Math.max(0, fee - sent) };
}

// The build this code runs as: a stop written by an older build is tried again once the code changes, so a fix
// reaches deals that were already stuck instead of waiting for Harsh to clear them
export const BUILD = String(process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 7);
export const stamp = (text) => `${text} [build ${BUILD}]`;
export const stampedThisBuild = (text) => new RegExp(`\\[build ${BUILD}\\]\\s*$`).test(String(text || ''));
