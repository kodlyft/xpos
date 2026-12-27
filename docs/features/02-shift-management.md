# Shift Management

X POS uses a shift-based workflow. Every POS session starts with opening a shift and ends with closing it. Shifts provide accountability, cash reconciliation, and transaction tracking.

---

## Opening a Shift

### Automatic Session Check
- When you open X POS, the app automatically checks if you already have an **open shift**
- If a shift is found, it resumes your session immediately with all settings loaded
- If no shift is found, the **Opening Dialog** appears

### Opening Dialog
1. **Select POS Profile** - Choose from available POS Profiles assigned to your user account
   - If only one profile is available, it is auto-selected
   - The company name auto-fills based on the selected profile
2. **Enter Opening Balances** - For each payment method (Cash, Card, Bank Transfer, etc.), enter the starting cash/balance amount
   - Cash amount typically reflects the float (starting cash in the register)
   - Other payment modes can have zero opening balances
3. **Click "Open Shift"** - This creates a POS Opening Shift document and initializes the POS session

### What Happens on Shift Open
- A **POS Opening Shift** document is created and submitted
- The POS loads all configuration from the selected POS Profile:
  - Payment methods, tax templates, print settings
  - Stock settings, warehouse assignments
  - Feature flags (returns, discounts, offline mode, etc.)
- If offline mode is enabled, items, customers, and stock data are pre-cached

---

## During a Shift

- All invoices created during the shift are linked to the POS Opening Shift
- The shift tracks:
  - Total number of invoices
  - Grand total and net total of all sales
  - Returns count and amounts
  - Payment method breakdowns
  - Tax summaries

---

## Closing a Shift

### Shift Summary Preview
Before closing, you can review a complete summary of the shift:
- **Total invoices** processed
- **Grand total** of all sales
- **Net total** (excluding taxes)
- **Returns count** and return amounts
- **Tax breakdown** by tax account (account head, rate, total amount)
- **Payment breakdown** by mode of payment

### Closing Dialog
1. The dialog shows a **payment reconciliation table** with columns:
   - **Payment Method** - Each mode of payment used during the shift
   - **Opening Amount** - Balance entered at shift start
   - **Expected Amount** - System-calculated amount based on invoices. Expected cash leaves out expenses, deposits and purchases you paid in cash during the shift
   - **Closing Amount** - The actual amount you count and enter. It starts empty, so type what you counted, even when it is 0
   - **Difference** - Calculated surplus or shortage (over/short). It shows "-" until you enter an amount
2. Enter the **actual closing amounts** for each payment method
3. Review any discrepancies between expected and actual amounts
4. Click **Close Shift** to finalize. If an amount is still empty, the dialog tells you which payment method to count first
   - Sales of the shift that wait on the device are sent first. If one is still waiting, the shift stays open and the dialog says how many; send it from the pending list (**Retry**), then click **Close Shift** again
   - If the server refused a sale of the shift, the dialog asks before closing. The refused sale is not in the shift totals and stays in the pending list
5. The dialog stays open with the title **Shift closed**. Click **Print Summary** to print a receipt-sized shift summary, or **Done** to start the next shift

The printed summary uses the **XPOS Shift Summary** print format. It shows sales, returns, debts collected, expenses, bank deposits, purchases paid in cash and, for each payment method, the opening, expected and counted amounts and the difference. When the POS Profile hides expected amounts from the cashier, the summary leaves out every figure except the counted amounts.

Gift cards sold for cash count in the Cash row. Gift-card payments appear on their own **Gift Card** row, which is filled in for you and cannot be edited, because no money reaches the till. See [Gift Cards](29-gift-cards.md#shifts-and-reports).

### What Happens on Shift Close
- A **POS Closing Shift** document is created with:
  - All invoices linked as child records (Sales Invoice Reference table)
  - Payment reconciliation details
  - Tax summary breakdown
  - Shift period (start/end times)
- The POS Opening Shift status changes from "Open" to "Closed"
- All POS state is reset
- The Opening Dialog appears for the next shift once you click **Done**

---

## Shift Actions in the Desk

### Closing a shift from the Desk
1. Open the **POS Opening Shift** while its status is **Open**
2. Click **Create Closing Shift**. A draft POS Closing Shift opens with the invoices, payments and expected amounts filled in. Expected cash already leaves out expenses, deposits and purchases paid in cash
3. Enter the closing amounts, then save and submit

Draft invoices of the shift that were already printed are submitted when the draft is prepared, the same as when closing from the POS.

Once closed, the same place shows **View Closing Shift**.

### Finding invoices that were not merged
When the POS uses **POS Invoice**, closing a shift merges its invoices into Sales Invoices in the background. If that did not finish, the submitted **POS Closing Shift** shows an orange warning and these buttons:

| Button | What it does |
|---|---|
| **View Unmerged Invoices** | Lists the affected invoices (the first 100) with date, customer and amount |
| **View Error** | Opens the latest error recorded for this shift. Needs access to Error Log |
| **Retry Consolidation** | Starts the merge again for the remaining invoices only. Reload the shift after a few minutes |

To find affected shifts, open the **POS Closing Shift** list and click **Show Unmerged Shifts**. It lists the latest 100.

If the merge keeps failing, open **View Error** first. A common cause is an item sold beyond its available stock: correct the stock, then retry.

---

## Tips

- Always reconcile cash carefully before closing the shift - discrepancies are recorded permanently
- If you need to leave temporarily, you can hold orders and return to the same shift later
- The shift closing document serves as a complete audit trail for the POS session
- Multiple users can have separate open shifts on different POS Profiles simultaneously
