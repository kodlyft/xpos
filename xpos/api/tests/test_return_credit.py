"""Credit a return leaves behind, and the Mode of Payment a gift card is redeemed through."""

import unittest
from unittest.mock import patch

import frappe

from xpos.api import customer_credit
from xpos.x_pos.overrides import mode_of_payment


class TestReturnCreditIsWhatTheSaleOwesBack(unittest.TestCase):
	def sources(self, notes, sale_outstanding):
		with patch.object(customer_credit, "frappe") as mock_frappe:
			mock_frappe.get_all.side_effect = [[], [frappe._dict(note) for note in notes]]
			mock_frappe.db.get_value.side_effect = lambda doctype, name, field: sale_outstanding[name]
			return customer_credit.list_credit_sources("CUST", "Co", "Debtors - T")

	def test_a_return_that_only_lowered_an_unpaid_sale_is_no_credit(self):
		rows = self.sources(
			[
				{
					"name": "RET-1",
					"posting_date": "2026-12-01",
					"outstanding_amount": -15000,
					"return_against": "SINV-1",
					"update_outstanding_for_self": 0,
				}
			],
			{"SINV-1": 0},
		)

		self.assertEqual(rows, [])

	def test_a_return_of_a_paid_sale_is_credit(self):
		rows = self.sources(
			[
				{
					"name": "RET-1",
					"posting_date": "2026-12-01",
					"outstanding_amount": -20000,
					"return_against": "SINV-1",
					"update_outstanding_for_self": 0,
				}
			],
			{"SINV-1": -20000},
		)

		self.assertEqual([(row["source_name"], row["available"]) for row in rows], [("RET-1", 20000)])

	def test_returns_of_one_sale_share_what_it_owes_back(self):
		rows = self.sources(
			[
				{
					"name": name,
					"posting_date": "2026-12-01",
					"outstanding_amount": -6000,
					"return_against": "SINV-1",
					"update_outstanding_for_self": 0,
				}
				for name in ("RET-1", "RET-2")
			],
			{"SINV-1": -8000},
		)

		self.assertEqual([row["available"] for row in rows], [6000, 2000])

	def test_a_return_that_keeps_its_own_balance_is_its_own_credit(self):
		rows = self.sources(
			[
				{
					"name": "RET-1",
					"posting_date": "2026-12-01",
					"outstanding_amount": -500,
					"return_against": "SINV-1",
					"update_outstanding_for_self": 1,
				}
			],
			{},
		)

		self.assertEqual([row["available"] for row in rows], [500])


class TestSpendingReturnCreditIsCapped(unittest.TestCase):
	def lock(self, requested, notes, sale_outstanding):
		pos = frappe._dict(name="POS-1", company="Co", use_customer_credit=1)
		frappe.get_system_settings("rounding_method")
		with (
			patch.object(customer_credit, "ensure_profile_allows"),
			patch.object(customer_credit, "get_invoice_type", return_value="Sales Invoice"),
			patch.object(customer_credit, "credit_account_supported", return_value=True),
			patch.object(customer_credit, "read_latest_on_lock"),
			patch.object(customer_credit.frappe.db, "rollback"),
			patch.object(
				customer_credit.frappe.db,
				"sql",
				side_effect=lambda query, name, as_dict: [frappe._dict(notes[name])],
			),
			patch.object(
				customer_credit.frappe.db,
				"get_value",
				side_effect=lambda doctype, name, field, **kwargs: sale_outstanding.get(name, name),
			),
		):
			return customer_credit.lock_credit_sources(pos, "CUST", "Debtors - T", requested)

	def note(self, outstanding):
		return dict(
			docstatus=1,
			is_return=1,
			customer="CUST",
			company="Co",
			debit_to="Debtors - T",
			outstanding_amount=outstanding,
			return_against="SINV-1",
			update_outstanding_for_self=0,
		)

	def test_credit_that_only_lowered_the_sale_cannot_be_spent(self):
		with self.assertRaises(frappe.ValidationError):
			self.lock(
				[{"source_type": "Sales Invoice", "source_name": "RET-1", "amount": 15000}],
				{"RET-1": self.note(-15000)},
				{"SINV-1": 0},
			)

	def test_two_returns_of_one_sale_cannot_spend_more_than_it_owes_back(self):
		with self.assertRaises(frappe.ValidationError):
			self.lock(
				[
					{"source_type": "Sales Invoice", "source_name": "RET-1", "amount": 6000},
					{"source_type": "Sales Invoice", "source_name": "RET-2", "amount": 6000},
				],
				{"RET-1": self.note(-6000), "RET-2": self.note(-6000)},
				{"SINV-1": -8000},
			)

	def test_credit_the_sale_owes_back_can_be_spent(self):
		locked = self.lock(
			[{"source_type": "Sales Invoice", "source_name": "RET-1", "amount": 6000}],
			{"RET-1": self.note(-6000)},
			{"SINV-1": -8000},
		)

		self.assertEqual(locked[0]["available"], 6000)


class ErpnextCheck:
	def validate_accounts(self):
		self.checked = [row.default_account for row in self.accounts]


class ModeOfPayment(mode_of_payment.XposModeOfPayment, ErpnextCheck):
	def __init__(self, mode_type, accounts):
		self.type = mode_type
		self.accounts = accounts


ACCOUNTS = {
	"Gift Cards - T": {
		"company": "Co",
		"root_type": "Liability",
		"is_group": 0,
		"account_type": "",
		"disabled": 0,
	},
	"Payable - T": {
		"company": "Co",
		"root_type": "Liability",
		"is_group": 0,
		"account_type": "Payable",
		"disabled": 0,
	},
	"Cash - T": {"company": "Co", "root_type": "Asset", "is_group": 0, "account_type": "Cash", "disabled": 0},
}


class TestGiftCardModeOfPayment(unittest.TestCase):
	def validate(self, mode_type, *accounts):
		doc = ModeOfPayment(
			mode_type, [frappe._dict(company="Co", default_account=account) for account in accounts]
		)
		with patch.object(mode_of_payment, "frappe") as mock_frappe:
			mock_frappe.get_cached_value.side_effect = lambda doctype, name, fields, as_dict: frappe._dict(
				ACCOUNTS[name]
			)
			doc.validate_accounts()
		return doc

	def test_a_general_mode_on_a_gift_card_liability_skips_the_erpnext_check(self):
		doc = self.validate("General", "Gift Cards - T", "Cash - T")

		self.assertEqual(doc.checked, ["Cash - T"])
		self.assertEqual(len(doc.accounts), 2)

	def test_a_payable_account_still_goes_through_the_erpnext_check(self):
		self.assertEqual(self.validate("General", "Payable - T").checked, ["Payable - T"])

	def test_only_a_general_mode_is_exempt(self):
		self.assertEqual(self.validate("Cash", "Gift Cards - T").checked, ["Gift Cards - T"])
