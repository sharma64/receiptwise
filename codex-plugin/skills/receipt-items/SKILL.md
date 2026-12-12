---
name: receipt-items
description: Review and categorise the line items on receipts held by a sparkkit-receipts server — working out which items need a category of their own, which lines are junk that should be left out of totals, and which receipts don't add up. Use when asked to tidy up, sort, categorise or review receipt items, or to find what still needs attention before lodging.
---

# Reviewing receipt line items

Receipts are extracted by a model and land here unreviewed. The job is to turn
that into something an accountant can rely on, without ever changing what the
docket says.

## The shape of the data

Every receipt has a category and a list of line items. An item may have a
category **of its own**; if it does not, it follows its receipt's. The tools
show a borrowed category in brackets — `(Materials)` means "inherited",
`Materials` means "set on this item".

Items are addressed as `<receipt-id>:<item-id>`, which the tools call a *ref*.
`items_list` and `items_review` print the ref under each row; the edit tools
take it.

## Rules you do not get to break

1. **Amounts are never edited.** There is no tool for it. If an amount looks
   wrong, say so and leave it — the record has to keep matching the paper.
2. **Nothing is deleted.** Not a receipt, not an item. Junk lines — loyalty
   points, subtotals, a personal purchase on a work docket — get *ignored*
   with `item_ignore`, which takes them out of the totals while leaving them
   on the record.
3. **Guesses are flagged, not filed.** A category you are unsure of is a
   question for the owner, not a quiet edit.
4. **Any tax- or BAS-facing output ends with:** `Review AI-extracted amounts
   before lodging.`

## How to work

Start with `items_review`. It returns the two things that actually need a
human: items with no category of their own, and items whose amount could not
be read.

For the uncategorised ones, most will be right to leave alone — an item on a
Materials receipt that is obviously materials needs nothing. Set a category
only where the item differs from its receipt:

- a drill bit set on an otherwise-materials Bunnings docket → `Tools`
- a phone charger on a Kmart homewares docket → `Office & Admin`
- fuel bought on a mixed docket → `Fuel`

Use `item_set_category` one ref at a time, and say what you changed and why.

For junk and personal lines, `item_ignore` them. The giveaways: a line with no
amount, a loyalty or points line, a subtotal or rounding line, anything
obviously not work. If a personal line is substantial, ask before excluding
it — the owner may want it kept for a different reason.

For items whose amount is missing, do not invent one. Report them, with the
merchant and date, so the owner can check the docket.

Where a docket abbreviation is unreadable later (`CBL TIE 100PK`), you may
expand it with `item_set_description`. Expand it, don't reinterpret it.

## Older receipts

Receipts filed before line items existed sometimes have `item:` or `items:`
lines left in their notes. `items_backfill_notes` finds those and turns them
into real items. It previews by default — show the preview, get agreement,
then call it again with `apply: true`.

## Finishing up

End with `items_summary` so the owner can see where the spend landed, and
mention anything you left for them: amounts you could not verify, categories
you were not confident about, and any receipt whose items do not add up to
its printed total.
