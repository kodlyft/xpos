import frappe
from frappe.utils import flt, json

from xpos.api.shifts import get_shift_cash_purchases
from xpos.api.utilities import get_invoice_type
from xpos.x_pos.doctype.pos_closing_shift.closing_processing.data import (
	get_payments_entries,
	get_pos_invoices,
)
from xpos.x_pos.doctype.pos_closing_shift.closing_processing.invoices import (
	submit_printed_invoices,
)
from xpos.x_pos.doctype.pos_closing_shift.closing_processing.utils import (
	get_base_value,
)


@frappe.whitelist()
def make_closing_shift_from_opening(opening_shift: str | dict):
	"""
	Build an unsaved POS Closing Shift from the given opening shift.

	`opening_shift` arrives as a dict on JSON requests and as a JSON string on
	form-encoded ones, so both are accepted.
	"""
	frappe.has_permission("POS Closing Shift", "create", throw=True)
	if isinstance(opening_shift, str):
		opening_shift = json.loads(opening_shift)
	frappe.has_permission("POS Opening Shift", "read", doc=opening_shift.get("name"), throw=True)
	doctype = get_invoice_type()
	submit_printed_invoices(opening_shift.get("name"), doctype)
	closing_shift = frappe.new_doc("POS Closing Shift")
	closing_shift.pos_opening_shift = opening_shift.get("name")
	closing_shift.period_start_date = opening_shift.get("period_start_date")
	closing_shift.period_end_date = frappe.utils.get_datetime()
	closing_shift.pos_profile = opening_shift.get("pos_profile")
	closing_shift.user = opening_shift.get("user")
	closing_shift.company = opening_shift.get("company")
	closing_shift.grand_total = 0
	closing_shift.net_total = 0
	closing_shift.total_quantity = 0

	company_currency = frappe.get_cached_value("Company", closing_shift.company, "default_currency")
	cash_mode_of_payment = (
		frappe.get_value(
			"POS Profile",
			opening_shift.get("pos_profile"),
			"cash_mode_of_payment",
		)
		or "Cash"
	)

	invoices = get_pos_invoices(opening_shift.get("name"), doctype)

	pos_transactions = []
	taxes = []
	payments = []
	pos_payments_table = []
	for detail in opening_shift.get("balance_details"):
		payments.append(
			frappe._dict(
				{
					"mode_of_payment": detail.get("mode_of_payment"),
					"opening_amount": detail.get("amount") or 0,
					"expected_amount": detail.get("amount") or 0,
				}
			)
		)

	invoice_field = "pos_invoice" if doctype == "POS Invoice" else "sales_invoice"

	for d in invoices:
		conversion_rate = d.get("conversion_rate")
		pos_transactions.append(
			frappe._dict(
				{
					invoice_field: d.name,
					"posting_date": d.posting_date,
					"grand_total": get_base_value(d, "grand_total", "base_grand_total", conversion_rate),
					"transaction_currency": d.get("currency") or company_currency,
					"transaction_amount": flt(d.get("grand_total")),
					"customer": d.customer,
				}
			)
		)
		base_grand_total = get_base_value(d, "grand_total", "base_grand_total", conversion_rate)
		base_net_total = get_base_value(d, "net_total", "base_net_total", conversion_rate)
		closing_shift.grand_total += base_grand_total
		closing_shift.net_total += base_net_total
		closing_shift.total_quantity += flt(d.total_qty)

		for t in d.taxes:
			existing_tax = [tx for tx in taxes if tx.account_head == t.account_head and tx.rate == t.rate]
			if existing_tax:
				existing_tax[0].amount += get_base_value(
					t, "tax_amount", "base_tax_amount", d.get("conversion_rate")
				)
			else:
				taxes.append(
					frappe._dict(
						{
							"account_head": t.account_head,
							"rate": t.rate,
							"amount": get_base_value(
								t,
								"tax_amount",
								"base_tax_amount",
								d.get("conversion_rate"),
							),
						}
					)
				)

		for p in d.payments:
			existing_pay = [pay for pay in payments if pay.mode_of_payment == p.mode_of_payment]
			if existing_pay:
				conversion_rate = d.get("conversion_rate")
				if existing_pay[0].mode_of_payment == cash_mode_of_payment:
					amount = get_base_value(p, "amount", "base_amount", conversion_rate) - get_base_value(
						d, "change_amount", "base_change_amount", conversion_rate
					)
				else:
					amount = get_base_value(p, "amount", "base_amount", conversion_rate)
				existing_pay[0].expected_amount += flt(amount)
			else:
				payments.append(
					frappe._dict(
						{
							"mode_of_payment": p.mode_of_payment,
							"opening_amount": 0,
							"expected_amount": get_base_value(
								p, "amount", "base_amount", d.get("conversion_rate")
							),
						}
					)
				)

	pos_payments = get_payments_entries(opening_shift.get("name"))

	for py in pos_payments:
		pos_payments_table.append(
			frappe._dict(
				{
					"payment_entry": py.name,
					"mode_of_payment": py.mode_of_payment,
					"paid_amount": py.paid_amount,
					"posting_date": py.posting_date,
					"customer": py.party,
				}
			)
		)
		existing_pay = [pay for pay in payments if pay.mode_of_payment == py.mode_of_payment]
		multiplier = -1 if py.payment_type == "Pay" else 1
		signed_amount = multiplier * abs(get_base_value(py, "paid_amount", "base_paid_amount"))
		if existing_pay:
			existing_pay[0].expected_amount += signed_amount
		else:
			payments.append(
				frappe._dict(
					{
						"mode_of_payment": py.mode_of_payment,
						"opening_amount": 0,
						"expected_amount": signed_amount,
					}
				)
			)

	cash_movements = frappe.get_all(
		"POS Cash Movement",
		filters={"pos_opening_shift": opening_shift.get("name"), "docstatus": 1},
		fields=["amount"],
	)
	cash_movement_total = sum(flt(row.get("amount")) for row in cash_movements)
	cash_movement_total += get_shift_cash_purchases(opening_shift, cash_mode_of_payment)
	if cash_movement_total:
		existing_cash = [pay for pay in payments if pay.mode_of_payment == cash_mode_of_payment]
		if existing_cash:
			existing_cash[0].expected_amount -= cash_movement_total
		else:
			payments.append(
				frappe._dict(
					{
						"mode_of_payment": cash_mode_of_payment,
						"opening_amount": 0,
						"expected_amount": -cash_movement_total,
					}
				)
			)

	closing_shift.set("pos_transactions", pos_transactions)
	closing_shift.set("payment_reconciliation", payments)
	closing_shift.set("taxes", taxes)
	closing_shift.set("pos_payments", pos_payments_table)

	return closing_shift


@frappe.whitelist()
def submit_closing_shift(closing_shift: dict):
	frappe.has_permission("POS Closing Shift", "submit", throw=True)
	closing_shift = json.loads(closing_shift)
	closing_shift_doc = frappe.get_doc(closing_shift)
	closing_shift_doc.flags.ignore_permissions = True
	closing_shift_doc.save()
	closing_shift_doc.submit()
	return closing_shift_doc.name
