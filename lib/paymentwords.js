// Accounts payable saying an invoice or payment is approved is about money, never the video. "It looks like everything
// is approved for payment in this week's run" (Delton at Viral Nation, ChatGPT x Duncan, Dec 16) matched "everything is
// approved", so the invoiced deal's email became a video approval: the brand got "Thanks for approving the video! We'll
// get it posted" and the deal's Next Action became "Render CTAs and post the video" (system check Dec 16 night).
export const PAYMENT_APPROVAL = /\bapproved\b[^.\n]{0,25}\b(?:for\s+)?(?:payment|pay\s*run|processing|disbursement|remittance)\b|\b(?:invoice|payment)s?\b[^.\n]{0,30}\b(?:is|are|has been|have been|was|been)\s+approved\b/i;
const VIDEO_APPROVAL_WORDS = /\bapprov\w*\s+(?:the\s+|your\s+)?(?:video|cut|draft|edit|reel)\b|\b(?:video|cut|draft|edit|reel)\s+(?:is|was|has been)\s+approved\b/i;
// The sentences of a text that approve a payment or invoice and say nothing of the video are dropped
export const withoutPaymentApprovals = (text) => String(text || '').split(/(?<=[.!?\n])/).filter((s) => !(PAYMENT_APPROVAL.test(s) && !VIDEO_APPROVAL_WORDS.test(s))).join(' ');
export const paymentApprovalOnly = (text) => PAYMENT_APPROVAL.test(String(text || '')) && !VIDEO_APPROVAL_WORDS.test(String(text || ''));
