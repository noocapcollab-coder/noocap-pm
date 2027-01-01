# PM lessons: Payments

Mistakes the PM made once and the rule that came out of each.

## A new campaign's video never takes the old campaign's payment
When: A brand books the same creator again and a video of the new campaign is posted.
Do: Count the video under the new campaign's deal, and leave it unpaid until that campaign's own invoice is paid.
Never: Copy the invoice date or the payment from an earlier campaign of the same brand and creator.
Seen 1 time(s). Source: Harsh correction.
## A payment reminder always asks for the payment
When: A payment chase is written, or a filter takes a sentence or phrase out of it
Do: Keep a clear ask in every reminder: when can we expect the payment, with the amount and invoice number when we have them
Never: Never send a reminder that only says thanks, like 'Thanks for checking on that with the AP team.'
Seen 1 time(s). Source: Harsh correction.
## Never ask a brand for payment proof it has already sent, even from a second deal on the same thread
When: A payment reminder is about to go to a brand, and the thread has another deal on it
Do: Check every deal on that email thread, paid ones included, and the thread itself for proof of payment. If proof is there, the money is checked on our side.
Never: Never ask for a transfer confirmation the brand has already attached, and never chase from a copy of a paid deal.
Seen 1 time(s). Source: Harsh correction.
## A brand saying how long its own transfer of our invoice takes is paying, not asking for our bank details
When: Our invoice (with its pay link) has gone out and the brand writes that its finance team will pay it and the bank transfer may take a few days
Do: Treat it as the payment being on its way: the deal stays Invoiced with no proof yet, answer only the questions the email asks (script timing, account email), and wait for the confirmation they promised
Never: Never raise a 'wants to pay by bank transfer, send me the payment details' ask to Harsh, never send our bank details, and never mark the deal Paid from it
Seen 1 time(s). Source: System check.
## Payment proof on a repeat-campaign thread pays the invoice it names
When: One brand thread carries two campaigns with an open invoice each, and the brand sends proof of a payment ("your November campaign payment of [amount]has been sent")
Do: Record the payment on the deal whose invoice the email names (by month, invoice number or amount), and when it names none, on the oldest open invoice; the other deal stays Invoiced and keeps its own due date
Never: Never mark the newer campaign's deal Paid from a payment the brand says is for the older one, and never pause a repeat campaign's deal as a duplicate while it holds its own open invoice
Seen 1 time(s). Source: System check.
## Never chase an invoice that Stripe shows as paid, and read every email with the brand first
When: Before writing or sending any payment reminder, above all when one brand has two bookings on the same email thread
Do: Check the invoice in Stripe, then read the emails filed on all of that brand's deals for the creator. If our side already said the money arrived, or took the last reminder back, hold it for Harsh.
Never: Never send a payment reminder from one deal's notes alone.
Seen 1 time(s). Source: Harsh correction.
## A payment marked paid outside Stripe never arrives with a Stripe payout
When: A Stripe invoice turns paid because someone marked it paid after the brand paid by Wise, bank transfer or PayPal
Do: Say the invoice was marked paid outside Stripe and that the money sits in the account the brand sent it to
Never: Tell the creator or Harsh that it came in through Stripe or reaches the bank with Stripe's next payout
Seen 1 time(s). Source: System check.
## A brand asking how else to pay an invoice we already sent gets a payment answer, never a billing-details ask
When: The brand writes after our invoice went out that it has a payment-method problem and asks for Wise, PayPal or another payment option we prefer
Do: Answer the payment question: point to the pay link or invoice already sent in the thread word for word, and if they need another method (Wise, PayPal, bank), ask Harsh on WhatsApp which one and use only the details he gives.
Never: Ask for their company billing details or promise to 'send an invoice through Stripe' when the deal already has billing details on file and an invoice sent; never type bank or Wise details Harsh did not give.
Seen 1 time(s). Source: System check.
## Billing details after the video is live mean the invoice gets issued or re-issued, never 'the invoice comes when the video is up'
When: A brand sends its company or billing details for the invoice on a deal whose video is already live or whose invoice already went out (deal at Posted, Invoiced or Paid, Posted Links filled, or our posted-links email in the thread).
Do: Treat it as a request to issue the invoice, or re-issue it billed to the company they named. If the creator invoices by hand (Brad), tell Harsh with the exact billing details and send nothing until the re-issued invoice exists; otherwise raise the invoice to those details.
Never: Never send the billing_details_ack ('we'll send the invoice together with the live video link as soon as the video is up') once the video is live or an invoice has gone, and never leave Next Action as 'post the video' on a posted deal.
Seen 2 time(s). Source: System check.
## Name the payment method that is really on file
When: An invoice email carries the creator's own payment details instead of a pay link
Do: Say PayPal when the details are a PayPal address, and bank transfer only when bank details are given.
Never: Write 'pay by bank transfer' above a PayPal address.
Seen 1 time(s). Source: Harsh correction.
## Every part of the PM reads the same billing numbers, and a fix reaches stuck deals on its own
When: Dec 24, 2026
Do: Take fee, paid and still-owed from billState() in the invoicer, the guard and Deal Memory; after a new build, retry deals an older build stopped
Never: Let one part compute what's owed its own way, or leave a deal stuck behind an old 'didn't go on its own' note after the bug is fixed
Seen 1 time(s). Source: Harsh correction.
## The rest of a split deal is the right invoice amount
When: Dec 24, 2026
Do: When earlier invoices on the deal are paid, accept an invoice for the fee minus what's already paid
Never: Stop a balance invoice as 'doesn't match the agreed fee' just because it's less than the whole fee
Seen 1 time(s). Source: Harsh correction.
## Invoice check: compare YouTube links by video id, and trust a company the brand already paid an invoice to
When: The invoice guard checks posted links and the billed-to company
Do: Match YouTube watch links by their v= id; accept the billed-to company when an earlier invoice to it on the same deal was paid
Never: Block an invoice because every youtube.com/watch link looks like the same post, or because the company details email is older than the transcript
Seen 1 time(s). Source: Harsh correction.
## Multi-video deals: each video's invoice goes out once it posts
When: A deal covers several videos paid one by one and the next video goes live
Do: Keep Final Rate as the whole fee (2 × [amount]= [amount]) and invoice what is still owed once the next video posts; put anything that must go with it (ad codes) in Send With Invoice so it's one email
Never: Treat a paid first invoice as the whole deal, or send the ad codes and the invoice as two separate emails when Harsh wants one
Seen 1 time(s). Source: Harsh correction.
## Every reminder is decided from the whole conversation, not from the deal's fields
When: The PM writes a payment reminder
Do: Read the whole thread first and write what fits where the payment really stands; when the check finds the reminder contradicts the thread, rewrite it with those findings and check it again
Never: Send a reminder the check flagged just because 'reminders always go', or log the finding and send anyway
Seen 1 time(s). Source: Harsh correction.
## A payment that went to a wrong account is chased as a recall, not as unpaid
When: The brand paid but the money went to a wrong account (our wrong bank details) and is being recalled or refunded
Do: Thank them for helping with the recall, ask for an update on it, and say we're ready for the payment to the correct details once it's back
Never: Send a plain 'when can we expect the payment to land' reminder, as if they never paid
Seen 1 time(s). Source: Harsh correction.
## Unpaid invoices get chased at least every 5 days, by name
When: An invoice is still unpaid after the first reminders
Do: Chase every 5 days at most until the money lands, and greet the contact by name (Hi Rich)
Never: Let the gap grow to 9 days on an overdue invoice, or open with Hi there when we know the contact's name
Seen 1 time(s). Source: Harsh correction.
## No payment nudge while the brand's payment waits on our own edits
When: The brand said it will pay once we make changes to the live post (title, pinned comment, tag, link) and nobody on our side has confirmed those changes are live
Do: Get the changes confirmed live, then send one email saying they are done; the payment question can ride on that email
Never: Never send a follow-up or check-in that only asks about the payment, and never say all the edits are complete unless someone on our side confirmed each one
Seen 1 time(s). Source: System check.
## Long payment terms never mean silence after we send or re-send an invoice
When: The brand's terms put the due date weeks away (net 45 after approval) and we've just sent or re-sent the invoice
Do: Three days after our send with no answer, send one light check-in: did it reach you, is it approved and in line for payment by the due date. Real reminders start once the due date passes.
Never: Never wait silently for a month because the due date is far off.
Seen 1 time(s). Source: Harsh correction.
## A brand that can only pay one way gets Harsh's answer, never our bank details
When: A brand says which payment methods it can use ("we can only pay via PayPal or Wise, would PayPal work?")
Do: Ask Harsh on WhatsApp which of the brand's methods works for the creator and draft from his answer word for word
Never: Decline a method on the creator's behalf ("Chris doesn't take PayPal") or send bank details for a transfer the brand said it cannot make
Seen 2 time(s). Source: System check.
## Every brand: keep sending payment reminders until the money is in the account or the brand sends payment proof
When: Any invoice that is sent and not yet in the account, when the brand only promises ("before Christmas", "within 48 hours") or says "we've paid" with no proof
Do: Keep the reminders going on the normal rhythm. Thank them, say it has not reached us yet and ask for an update. Stop when Stripe shows it paid, Harsh marks the deal Paid, or the brand sends proof (a receipt, screenshot or transfer confirmation) for this invoice. After proof, ask Harsh every 3 days whether it landed.
Never: Never treat a promise or a 'we paid' line as money received. Never mark a deal Paid from a receipt alone. Never remind a brand that already sent proof, unless Harsh says the money has not landed.
Seen 1 time(s). Source: Harsh correction.
## A new campaign's posted video is not invoiced by the brand's older deal
When: A video card is posted and the same brand x creator has an older deal at Invoiced or Paid, while the card is linked to its own newer deal (a repeat campaign in the same thread)
Do: Log the revenue row as not invoiced yet, ask for the new campaign's invoice (rate from the new agreement, or ask Harsh) and send the brand the live links and proof it asked for
Never: Copy the older deal's invoice date, number or reminder count onto the new campaign's video or write 'already invoiced on the X deal' when the card's own deal has no invoice
Seen 1 time(s). Source: System check.
## A paid invoice for part of the fee does not make the deal Paid
When: A deal is billed in parts by hand (an 'extra' invoice for some of the videos) and that part is paid while other videos or money are still owed
Do: Keep the deal at its working or Invoiced stage, write 'INV-xxx X paid on <date>, Y still owed for <what>' in Deal Memory's BILLING line and Next Action, and raise the rest when it is due
Never: Set Deal Stage Paid, a Paid Date or 'collect the NOOCAP cut' while Final Rate is more than what has been paid
Seen 1 time(s). Source: System check.
## An unpaid invoice is chased even when the deal has no amount on it
When: A deal is Invoiced and unpaid but has no Stripe parts and no Final Rate or Invoice Amount (invoice sent outside Stripe)
Do: Keep chasing on the normal rhythm without naming an amount
Never: Never stop chasing an unpaid invoice silently because the amount is missing
Seen 1 time(s). Source: Harsh correction.
## A duplicate deal never shows as money of its own in Agency HQ
When: A deal's notes say it is a DUPLICATE of another deal (two deals made from one email thread)
Do: Leave the duplicate out of Agency HQ money, so only the real deal shows paid or unpaid
Never: Never show a paid deal as unpaid because a paused copy of it is still sitting at an earlier stage
Seen 1 time(s). Source: Harsh correction.
## A brand that pays through its own platform gets no billing ask, and a platform's payment-request email is money to claim
When: The brand said no invoice is needed because it pays through its platform (Upfluence Pay and the like), or an automated platform email says a payment request is waiting
Do: Tell Harsh once that the payment is ready to claim on the platform, with the amount and the claim link. Keep the deal on the brand's real contact and thread. Leave Billing reminders off for that deal.
Never: Send the billing-details ask to a brand that said no invoice is needed, or address any email To an automated sender such as publishr@, notifications@ or no-reply, or move the deal's Brand Email and Thread ID onto that notification.
Seen 2 time(s). Source: System check.
## An invoice or payment approved by accounts payable is never a video approval
When: A brand's finance or invoicing person writes that the invoice or payment is approved ("everything is approved for payment in this week's run", "your invoice has been approved"), usually on a deal already at Invoiced
Do: Read it as a brand_reply about money: the deal stays Invoiced, Next Action waits for the payment after the date they gave, and no email is needed unless they asked something. Only an approval of the video, cut or draft itself is a video approval
Never: Never send the 'thanks for approving the video, we'll get it posted' reply, never set Next Action to rendering or posting, never move a card or tracker row, and never write invoice or money lines on a video card
Seen 1 time(s). Source: System check.
## A brand listing what our invoice must show wants it reissued; the bank details it gives are its own
When: A brand (or its agency) replies to our invoice with requirements: Bill To company, publishing date, account or post link, payee legal name, email and billing address, sometimes with its own bank or Wise details
Do: Treat it as a request to reissue that invoice with those fields. Ask Harsh once to reissue it, quoting the fields word for word, and keep the deal at Invoiced.
Never: Answer with our own bank details, put the brand's bank details on our invoice as where to pay, or chase the old invoice as if nothing was asked.
Seen 2 time(s). Source: System check.
## A payment chase only asks for an invoice that went out and is still unpaid
When: Writing any payment chase on a deal billed in parts (one invoice per video or per payment), or after the brand sent proof that it paid
Do: Chase only the invoice part that was actually sent and is still open, with that part's number and amount. If the brand sent payment proof after the invoice, nothing is chased: tell Harsh the money is in so he can mark it paid in Stripe
Never: Never chase the deal's full rate or a Stripe draft that was never sent, never ask for money for a video that is not made or invoiced yet, and never chase an invoice the brand already showed proof of paying
Seen 3 time(s). Source: System check.
## An email the PM sends on its own never skips a Needs you hold
When: Any new code path that sends a brand email by itself (auto-send of invoices, cuts, scripts, chases)
Do: Send through autoSend (lib/outbox.js), which holds a draft whose Why starts with Needs you and runs autoHoldReason; keep approveAndSend for Harsh's own Send tap
Never: Call approveAndSend from a heartbeat or any automatic step, because it sends whatever the draft's flags say
Seen 1 time(s). Source: System check.
## A posted sponsor video sends its invoice and live link on its own
When: A sponsor deal is Posted, its live link is on the card or deal, and the brand's billing details are in
Do: Raise the invoice and send it with the live link in the brand's thread straight away; tell Harsh once on Discord. If a check stops it, leave it in Approvals and tell Harsh what's missing
Never: Never park a posted sponsor invoice in Approvals waiting for a tap when every check passes
Seen 1 time(s). Source: Harsh correction.
## The invoice check must not stop a correct partial invoice or a company the brand sent in a file
When: An invoice covers some of the videos on a multi-video deal, or the billed-to company came from the brand's template, contract or attachment
Do: Count the videos whatever words describe them, accept an amount the brand itself asked for, and accept billing details whose source is a file the brand sent
Never: Never block Send with 'doesn't match the agreed fee' or 'isn't in the brand's emails' when the brand asked for that amount or sent that company in a file
Seen 1 time(s). Source: Harsh correction.
## Every brand payment that arrives gets a "thanks, we've received the payment" email
When: Stripe shows a brand's invoice paid, or the brand writes about a payment that is already marked Paid
Do: Send the fixed payment thank-you in the brand's thread confirming we received it, once per thread, with no extra alert to Harsh
Never: Never just log a brand's "please confirm you received it" because the deal is already Paid, and never wait for the brand to write before thanking them
Seen 1 time(s). Source: Harsh correction.
## Our email counts as an invoice sent only when it hands one over (an invoice PDF, or 'please find the invoice attached')
When: Deciding whether one of our emails sent an invoice, or writing a payment chase
Do: Count an invoice as sent only when our email attaches an invoice file or says it hands one over, and the deal has an Invoice Sent Date from that email. A chase names the invoice's real amount and date.
Never: Treat 'share your billing details so we can raise the invoice' (or any attachment on it) as an invoice sent, or chase a brand for an invoice that never went out.
Seen 1 time(s). Source: Harsh correction.
## Pay the way the brand said it can pay
When: A brand says which payment method it can or cannot use ("our US entity does not process bank transfers, a PayPal link would be preferable")
Do: Send the method they asked for when we have it on file (a PayPal or Stripe pay link), otherwise ask Harsh once for that link or for his choice of their other billing entity
Never: Never answer a "we can't pay by bank transfer" email with bank details
Seen 1 time(s). Source: System check.
## "We already paid" about money we never invoiced goes to Harsh, never a receipt request
When: A brand says a collaboration was already paid (or asks which payment we mean) and the deal has no invoice of ours: no Invoice Sent Date, Invoice Number, Invoice Amount or Stripe invoice
Do: Leave the deal unpaid, ask Harsh on WhatsApp whether the creator got the money and what to answer, and stop billing reminders on that deal until he decides
Never: Never send a payment_proof_ask or any "please share the bank receipt" email for a payment we never asked for, and never keep the billing-details cadence running after the brand says it already paid
Seen 2 time(s). Source: System check.
## Our own quote is not an agreed fee, and an add-on rate is never the deal's fee
When: Filling a missing Final Rate from the deal's memory, or asking a brand for billing details
Do: Take a fee only from a signed contract, the brand's own words or an amount the brand accepted. A price we quoted waits on the brand (rule 82).
Never: Never set Final Rate from a rate for whitelisting, usage rights, boosting or ad codes, or from an amount only our side has named, and never ask for billing details on it.
Seen 1 time(s). Source: System check.
## A payment with proof inside an email about something else is still a payment
When: A brand email carries two things at once, such as a payment screenshot and the next brief, or a receipt and script notes
Do: Handle the main ask as usual and also tell Harsh the money is in, with the proof attached, so he can check it landed and close the invoice. Keep the deal open while any deliverable is still owed.
Never: Never let the second half of the email drop because the first half picked the event, and never chase an invoice the brand has shown proof for.
Seen 1 time(s). Source: System check.
## No billing-details reminder while the brand's newest email is unanswered
When: A billing reminder is due on a deal and the brand wrote after our last email (an approval, a question, "how should we pay you?")
Do: Answer the brand's email first. A brand asking how to pay us is Harsh's question (invoice, Stripe link, platform), so it goes to him; the reminder cadence resumes after our reply.
Never: Send or draft "Just following up on this, could you send your billing details" minutes after the brand wrote, ignoring what they asked.
Seen 2 time(s). Source: System check.
## A brand that points to the contract or a W-9 for billing has answered the billing ask
When: The brand replies to our billing-details request by saying the details are in the signed contract or agreement, or sends a W-9 / vendor form for us to fill in
Do: Treat the billing ask as answered and hand the invoice and the form to Harsh (rule 89)
Never: Send another billing-details request or reminder to that brand
Seen 1 time(s). Source: System check.
## Platform invoices (Faved, creator.co) carry one set of bank details and never get an emailed invoice
When: Invoicing a deal booked through Faved or creator.co
Do: Make the platform PDF with only Stripe's bank-transfer block when the creator's Stripe has bank transfers on; Harsh uploads it
Never: Print our Relay/bank details next to Stripe's, or auto-draft an invoice email or billing ask to the platform
Seen 1 time(s). Source: Harsh correction.
## Money going to our bank account is not a request for our bank details
When: A brand or agency says it will release, transfer or send the payment to the creator's bank account (usually explaining its payment timeline) after our invoice went out with a Stripe pay link
Do: Read it as a payment timeline. Record the date they gave on the deal and send nothing, or at most a one-line thanks if no one on our side has answered yet. Bank or PayPal details go only when the brand asks for them or says it can't use the pay link.
Never: Open a bank-details email with 'Of course' when nobody asked, or treat the words 'bank account' in a payout sentence as a payment-method question.
Seen 1 time(s). Source: System check.
## Any email that asks for billing details counts as the billing ask
When: An email of any kind (ad code, posted links, a hand-written reply) asks the brand for its company or billing details
Do: Stamp the deal's Billing Request Sent when it is sent, so the automatic billing_on_approval ask and reminders count from it
Never: Never send the fixed billing ask into a thread where we asked for the same billing details minutes or days earlier
Seen 1 time(s). Source: System check.
## Bank or PayPal details only answer an invoice that went out, with that invoice's amount
When: A brand email mentions a bank transfer, wire, ACH or PayPal
Do: Check that an invoice already went out (invoice number, sent date or amount on the deal). If it did, send the verified details with that invoice's amount and number. If no invoice exists yet and the brand asks for an invoice or a tax form, the invoice and the form come first and the ask goes to Harsh.
Never: Draft bank details when the brand asked us for an invoice or a W-9, or quote the deal's full rate when our side already agreed to bill part of it.
Seen 1 time(s). Source: System check.
## An invoice the brand asked us to revise is not chased
When: The brand says it will only pay part of the invoice (fewer videos, another amount or entity) and asks for a revised invoice
Do: Keep 'We owe: revised invoice' open, ask Harsh for the amount, and raise the revised invoice from his answer
Never: Never chase the old invoice, never pick the revised amount yourself, never write 'no balance due' in Deal Memory
Seen 1 time(s). Source: System check.
## Only the creator's side sends an invoice: a brand saying it received ours is a brand reply
When: The brand writes that it got our invoice and forwarded it to finance or accounts for payment
Do: File it as brand_reply; if nothing else is asked, the fixed invoice_received_ack answers it (stage Invoiced/Posted); if Stripe already shows it paid, nothing is needed
Never: Never treat the brand's email as 'the creator sent the invoice', never draft an Invoice email waiting for an attachment from it
Seen 1 time(s). Source: System check.
## No repeat billing-details requests if already provided or requested
When: The brand has already provided billing details in the thread or a previous request for them is still outstanding
Do: Check the deal's history, thread, and billing tracker to confirm if billing details were already provided or requested; only ask if you do not have them. Never send a duplicate request for billing details if the email thread or deal memory already contains them.
Never: Send a request for billing details that you have already received or already asked for in the same thread
Seen 1 time(s). Source: Draft rejected.
## Instagram share and Story links are real posted links
When: Checking posted links before an invoice goes out
Do: Accept instagram.com/share/ and instagram.com/stories/<user>/<id> as posted links, the same as /reel/ and /p/.
Never: Never block an invoice because a posted link is a share link or a Story link.
Seen 1 time(s). Source: Harsh correction.
## A payment chase never says we finished a form or step that nobody on our side confirmed
When: Writing any payment chase or follow-up where the brand asked us to fill in a vendor form, payment platform (Trolley, Tipalti, W-9) or other onboarding step
Do: Ask for the payment date only. Say the form is done only when our own email in the thread or Harsh said so.
Never: Never write 'we have updated / filled out / submitted the form or details' because the deal's Next Action mentions the step.
Seen 2 time(s). Source: System check.
## Deal Memory billing follows the invoice actually paid, not the split the brand first proposed
When: A brand proposes split payments (50% upfront, 50% after posting) but the invoice that went out and got paid was for the full amount
Do: Write in Deal Memory and Payment Terms what was invoiced and paid (amount, invoice number, date) and that no balance is due
Never: Keep '50% paid, balance pending publication' when Stripe shows the whole amount paid, or raise a second invoice for a balance nobody owes
Seen 1 time(s). Source: System check.
## No payment chase before the date the brand said it pays
When: A deal is Invoiced and the brand's terms or emails say when they pay (Net 15, within 30 days, a date)
Do: Set Invoice Due Date from the terms (from the invoice date when they run from the invoice), stay quiet until then, and send the first reminder the day after the due date
Never: Use the 3-day Stripe default when the deal has payment terms, or send an 'is it on track' reminder inside the brand's payment window
Seen 1 time(s). Source: Harsh correction.
## A fee the brand already scheduled through a partner platform needs no invoice
When: A video is approved or posted and the thread shows the brand set up the payment itself through a partner or affiliate platform (Awin and similar), e.g. 'your payment is scheduled for July 14th, net payment terms in Awin'
Do: Read the whole thread for how the fee is paid before asking anything. Record 'Paid through <platform>' in the deal's BILLING line, leave the deal without an invoice, and ask Harsh once whether the platform payment landed.
Never: Ask such a brand for company billing details, draft an invoice for it, or flag it as 'posted, no invoice'. Never reply to a plain 'these are approved' with a billing ask.
Seen 1 time(s). Source: System check.
## A revised invoice belongs to the deal whose invoice it replaces
When: A brand asks for a revised or corrected invoice while two deals with them share one email thread
Do: Check which video the brand's email is about ("payment for the first video", the old invoice number) and record the revised invoice and its payment on that deal. Keep the other deal unpaid and uninvoiced until its own invoice goes out.
Never: Never file a revised invoice on the newest deal in the thread just because it is the newest, and never mark a deal Paid from a payment that settled another deal's invoice.
Seen 1 time(s). Source: Harsh correction.
## Brand asked for the invoice but the deal had no fee, and the fee was in the signed contract
When: A brand asks for the invoice and Final Rate USD is empty
Do: Read the fee from the signed contract linked to the deal (CONTRACTS file) and from the thread, set Final Rate USD, and draft the invoice for Harsh's Send. Only ask Harsh when neither has an amount.
Never: Never park an invoice request on 'add the fee' while a signed agreement with the fee sits on the deal. Never write that a file (like a Story screenshot) is attached when it is not.
Seen 1 time(s). Source: Harsh correction.
## Payment reminders always go out, unless the brand sent payment proof
When: An invoice is unpaid, no payment proof has come for it, and the 3/5/9 weekday reminder is due
Do: Send the reminder on schedule; anything that would have held it (live link owed, unanswered brand email, a payment date they gave, a 'we paid' claim) goes into the email's wording
Never: Never hold, skip, auto-reject or block a payment reminder, in the PM, the second check or the system check. The one exception (Harsh, Dec 31): the brand has sent proof of payment for this invoice, so the reminders stop.
Seen 2 time(s). Source: Harsh correction.
## A posted video must always end up invoiced: record the post and read billing details from files
When: We email the brand that the video is live with its links, or the brand sends billing details as a screenshot or PDF
Do: Save the live links and move the deal to Posted from our own email; read billing details from image/PDF attachments when the email talks about billing
Never: Never leave a posted video sitting at Approved, or billing details unread in an attachment, so the invoice never goes
Seen 1 time(s). Source: Harsh correction.
## A brand's "we paid" in an old deal thread can be about a newer invoice
When: A brand says it paid in a thread whose deal isn't paid in Stripe, while another deal of the same brand and creator is
Do: Check the brand's other deals with that creator in Stripe; if one is paid, send the fixed thank-you in the thread the brand wrote in, and leave the old deal unpaid
Never: Never mark the old deal Paid on the brand's word, and never leave a brand's payment email unanswered because the matched deal had no Stripe invoice
Seen 1 time(s). Source: Harsh correction.
## A multi-video deal is billed when its videos are done, not after the first one
When: A deal covers 2 or more videos for one fee and the first video goes live while the others are still being scripted, filmed or edited
Do: Wait until every video in the deliverables is live (or the brand asks for the invoice, or the terms split payment per video) before asking for billing details or raising the final invoice. While a script or cut is owed, emails answer the brand's latest message about the work.
Never: Ask for company billing details or invoice the full fee of a multi-video deal after only the first video is posted, and never redraft a billing ask Harsh already rejected on the same deal without anything new.
Seen 4 time(s). Source: System check.
## One WhatsApp per payment
When: Stripe already showed a brand's payment and marked the deal Paid, then the brand emails that finance has paid
Do: Record the email on the deal (Last Brand Reply) and stop there: Harsh already heard about the money from Stripe.
Never: Never send a second 'Paid' WhatsApp for the same payment, and never ask Harsh to check money Stripe already showed as arrived.
Seen 1 time(s). Source: System check.
## When Stripe shows the brand's payment arrived, thank them without asking Harsh
When: A brand says it paid, or the PM was waiting on proof, and the creator's Stripe shows the invoice paid (or a real receipt came)
Do: Send the fixed payment_received_thanks reply in the brand's thread on its own, once, and drop any 'send us the proof' draft
Never: Never ask Harsh whether to thank a brand whose Stripe invoice is paid, and never count the brand's own 'we paid' (even rewritten into the deal memory) as proof
Seen 1 time(s). Source: Harsh correction.
## Money paid in Stripe is marked Paid everywhere: deal and Revenue sheet
When: The Stripe check finds an invoice paid
Do: Mark the deal Paid and tick the matching Revenue row Paid with the payment date, so the dashboard moves it out of Awaiting payment
Never: Never leave a Revenue row under Awaiting payment once Stripe shows the invoice paid
Seen 1 time(s). Source: Harsh correction.
## Creator's billing address and Tax ID stay off invoices
When: Raising or emailing an invoice for a creator whose Creator Payment Details has a Billing Address or Tax ID
Do: Use those only for contracts; the invoice carries the brand's details, the amount and the pay link (bank details only when the brand asks)
Never: Never print or write the creator's own billing address or Tax ID on an invoice, its PDF or the invoice email
Seen 1 time(s). Source: Harsh correction.
## Billing ask on video approval sends on its own
When: The brand approves the final video or tells us to publish it, and we have no company details yet
Do: Send the fixed reply billing_on_approval straight away: we'll post as soon as possible and share the live link, please send your company billing details so the invoice goes with it
Never: Never hold this ask for Harsh's approval, and never wait until after posting to ask for billing details
Seen 1 time(s). Source: Harsh correction.
## Billing details in a brand email are always saved
When: A brand replies with its company name, address and tax ID for the invoice
Do: Save them to Billing Details on the deal and raise the invoice; if the first invoice was sent by hand, tell Harsh the rest of the fee is waiting
Never: Never leave billing details only in the deal memory, and never skip a posted deal's remaining invoice in silence
Seen 1 time(s). Source: Harsh correction.
## Billing asks must not run out of time
When: A deal is Approved or Posted and the brand's company details aren't on file
Do: Ask for the billing details in the same heartbeat, ahead of the slow payment checks on invoices already sent
Never: Never leave a deal that needs a billing ask at the end of the Invoices list where the step runs out of time
Seen 2 time(s). Source: Harsh correction.
## Ask for company details when the brand approves the video
When: The brand approves the final video and says to publish
Do: Ask for their billing details right away, so the invoice goes out together with the live link.
Never: Never wait until after posting to ask for billing details.
Seen 1 time(s). Source: Harsh correction.
## Greet the person the email is going to
When: Writing any email, above all a payment chase that goes to a finance or payments address rather than the usual contact
Do: Greet whoever is in To by the name they signed with (the payments team's Pavinder, not the campaign contact), and keep the usual contact on Cc
Never: Never open with the campaign contact's name while the email goes to a different person or team address, and never greet a company's mailbox name ("Katlas Media" is not a person)
Seen 6 time(s). Source: System check.
## A due date in a brand email comes from the brand's terms
When: Writing a payment chase or reminder that names a due date
Do: Quote a due date only when the thread or the deal's Payment Terms give it (Net 30 agreed, the brand's own 'paid on 13/11'). When no terms were agreed, ask when we can expect the payment instead. Match the count: two invoices sent = 'the two invoices'.
Never: Quote a due date that was filled in as a Net 30 guess, or call two invoices 'the invoice'.
Seen 2 time(s). Source: System check.
## One invoice email per Stripe invoice
When: Drafting an invoice email for a Stripe invoice, from WhatsApp or from the heartbeat
Do: Before drafting, look for an Approvals row with the same Stripe invoice id that is waiting or already sent; if there is one, draft nothing. With split terms (part upfront, part after publication) the final invoice waits until the video is live, whatever the stage or an earlier invoice request says.
Never: Draft a second invoice or payment-chase email for an invoice that already has one, or put two cards for one invoice in front of Harsh.
Seen 4 time(s). Source: System check.
## Chase payment where the brand said invoices go
When: A brand names a finance or accounts address for invoices, or asks for reminders in the invoice thread
Do: Send invoices and every payment chase to that address, in the thread where the invoice went, with the usual contact on Cc.
Never: Never chase payment in the contact's deal thread once the brand named a finance address, and never put an estimated date in a brand email.
Seen 1 time(s). Source: Harsh correction.
## Answer the brand's question inside the payment chase, never instead of it
When: A payment chase is due but the brand's latest email to us is a question we have not answered
Do: Put the answer (the live link, the info they asked for) in the same payment reminder
Never: Hold, skip or reject a payment chase because the brand's question is still open (Harsh, Nov 23: 'send reminders no matter what')
Seen 5 time(s). Source: System check.
## Chase where the brand told us to chase
When: Writing a payment chase or reminder on a deal where the brand said how invoices or reminders must be sent (which thread, which finance address, which portal)
Do: Read the thread for the brand's own instructions first and follow them: reply in the thread the invoice went out in and copy the finance address they named. If the deal's Thread ID points at the old collab thread, switch it to the invoice thread before drafting.
Never: Chase in the collab thread without finance when the brand asked for the invoice thread with finance in copy, or send a second chase the same day as one already sent by hand.
Seen 1 time(s). Source: System check.
## Invoiced only when an invoice really went out
When: Reading an email that mentions an invoice, or creating a deal from an old thread
Do: Move a deal to Invoiced only when our invoice was actually sent (Approvals, Stripe, or the creator's own invoice to the brand) and record its date. When the brand sends billing details, raise the invoice; asking for details is not invoicing.
Never: Never set Invoiced or Paid from the AI's reading of an email, and never leave a deal at Invoiced with no invoice date, number or Stripe invoice.
Seen 2 time(s). Source: Harsh correction.
## Stop chasing billing details after 3 reminders or when the brand pays through a platform
When: The video is posted and the invoice needs the brand's company details
Do: Since Harsh, Nov 24 (code 422745a: "why do I have to remind you again and again"), the billing-details ask is repeated every 3 days with no cap until the details arrive, Polar x Valeri included. Never nudge while our own latest email in the thread is still unanswered, and never put a billing ask inside a follow-up or cut email.
Never: Draft a billing reminder hours after our last email, or inside another email. Do not reject a plain billing reminder for its count or because the brand once mentioned a portal.
Seen 2 time(s). Source: System check.
## A claimed payment needs proof
When: A brand says 'we've already paid' with nothing attached
Do: Check Stripe, then earlier proof in the deal that is dated on or after THIS invoice; if neither, ask for the transfer receipt or reference.
Never: Mark it paid, use proof of an earlier payment (a first half, an old invoice) for a later invoice, or ask again for proof they already sent for this invoice.
Seen 7 time(s). Source: Rulebook.
## Upfront money does not close the deal
When: A payment arrives before the video is posted
Do: Record it as an upfront part payment and keep the deal open.
Never: Mark the whole deal Paid.
Seen 1 time(s). Source: Rulebook.
## Brand asked for the invoice = raise it
When: A brand asks for the invoice
Do: Draft the invoice right away, To the address the brand named for invoices (Brad is invoiced by hand, never flag his Stripe). If the fee is missing on the deal, ask Harsh once for it instead of writing a reply.
Never: Reply that it will come later.
Seen 2 time(s). Source: Rulebook.
## Retire a before-due reminder after the due date
When: A payment chase is waiting and the due date passes
Do: Replace it with a real past-due chase.
Never: Send 'is it on track for the due date' after the date.
Seen 1 time(s). Source: Rulebook.
## Scheduled is not paid
When: A brand writes about paying
Do: Only Stripe showing it paid, or a receipt / transfer reference, counts as paid. 'In our payment queue', 'scheduled', 'will be paid on' = note the date and keep it Invoiced.
Never: Mark Paid from a promise, ask for proof of a payment that hasn't happened, or send an 'is it on track' check-in before the date the brand already gave.
Seen 4 time(s). Source: Rulebook.
## Invoice emails are one line plus payment details
When: Writing an invoice email
Do: One sentence and the payment details.
Never: Add extra paragraphs or filler.
Seen 1 time(s). Source: Rulebook.
