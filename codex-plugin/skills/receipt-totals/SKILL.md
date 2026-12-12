---
name: receipt-totals
description: Pull spend and GST totals out of a sparkkit-receipts store for a month, a quarter or the Australian financial year — for BAS prep, a tax summary, or working out where the money went. Use when asked what was spent, how much GST, what a period's totals are, or to prepare figures for an accountant or the ATO.
---

# Totals, GST and periods

## Periods

The Australian financial year runs **1 July to 30 June**. Every tool takes
`financial_year_to_date: true` for the current one, or `month: "YYYY-MM"` for
a single month. For a quarter, call the month three times and add them up —
there is no quarter filter, and inventing one in your head is how a BAS goes
wrong.

BAS quarters: Jul–Sep, Oct–Dec, Jan–Mar, Apr–Jun.

## Which total to use

`receipts_summary` totals whole receipts. `items_summary` totals line items,
with ignored lines left out. They disagree when a receipt's items do not add
up to its printed total, or when items have been filed under a different
category from their receipt. Both are right about different questions:

- "What did I spend at Middy's?" → `receipts_summary`
- "How much of my spend was tools rather than materials?" → `items_summary`

Say which one you used. If the two disagree by more than rounding, say so and
point at the receipts causing it — `items_summary` reports them.

## GST

GST is only ever what was printed on the docket. Do not derive it by dividing
by eleven: plenty of what a tradie buys is GST-free (education, some food),
and a receipt with no GST line has `null`, not zero. If GST is missing on
receipts that clearly carried it, report that as a gap rather than filling it.

## Home building versus work

`Home Building` is the owner's own place, not the business. It is in the same
store deliberately, so it has to be *excluded* from anything work- or
tax-facing unless you are explicitly asked for the lot. Filter it out, and say
that you did.

## Output

Give the figure, the period, and where it came from. Round to cents, never up
to dollars. Keep merchant names as they are stored.

Every total you hand over for tax, BAS or invoicing ends with:

```
Review AI-extracted amounts before lodging.
```

That is not decoration. These figures were read off photographs by a model,
and the person lodging them is the one who carries the consequences.
