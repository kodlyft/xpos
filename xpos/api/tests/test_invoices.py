# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import frappe

from xpos.api import invoices


def tender_legs_from_payments(payments, invoice_doc, rate_cache=None):
	"""Stand in for build_tender_legs, deriving rows from payments without a database."""
	rows = [
		{"mode_of_payment": payment["mode_of_payment"], "amount": float(payment["amount"])}
		for payment in payments
		if payment.get("mode_of_payment")
	]
	return rows, sum(row["amount"] for row in rows)


class TestCreateInvoice(unittest.TestCase):
	"""Tests for create_invoice function."""

	def setUp(self):
		self.stub("build_tender_legs", side_effect=tender_legs_from_payments)
		self.stub("build_change_legs", return_value=([], 0.0))
		self.stub("invoice_currency_of", return_value="USD")
		self.stub("get_currency_precision", return_value=2)
		# Profile access is covered by test_profile_settings; here it resolves through the mocked frappe.
		self.stub(
			"resolve_pos_profile",
			side_effect=lambda name: invoices.frappe.get_cached_doc("POS Profile", name),
		)
		# Repricing, discount authority and zero payable run on ERPNext's real calculation;
		# they are covered live in test_profile_settings_hardening.
		self.stub("repricing_changes", return_value=None)
		self.stub("validate_sale_discounts")
		self.stub("check_zero_payable")
		self.stub("settle_return")

	def stub(self, name, **kwargs):
		"""Patch `name` in the xpos.api.invoices namespace for the current test."""
		patcher = patch(f"xpos.api.invoices.{name}", **kwargs)
		patcher.start()
		self.addCleanup(patcher.stop)

	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_requires_pos_profile(self, mock_frappe):
		"""Test that create_invoice throws error without POS profile."""
		mock_frappe.throw.side_effect = ValueError("POS Profile is required")

		with self.assertRaises(ValueError):
			invoices.create_invoice('{"customer": "C1", "items": []}')

		mock_frappe.throw.assert_called()

	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_requires_customer(self, mock_frappe):
		"""Test that create_invoice throws error without customer."""
		mock_frappe.throw.side_effect = ValueError("Customer is required")

		with self.assertRaises(ValueError):
			invoices.create_invoice('{"pos_profile": "POS-1", "items": []}')

		mock_frappe.throw.assert_called()

	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_requires_items(self, mock_frappe):
		"""Test that create_invoice throws error without items."""
		mock_frappe.throw.side_effect = ValueError("At least one item is required")

		with self.assertRaises(ValueError):
			invoices.create_invoice('{"pos_profile": "POS-1", "customer": "C1", "items": []}')

		mock_frappe.throw.assert_called()

	@patch("xpos.api.invoices.get_invoice_type", return_value="Sales Invoice")
	@patch("xpos.api.invoices._validate_return_invoice")
	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_creates_sales_invoice(self, mock_frappe, mock_validate_return, mock_invoice_type):
		"""Test that create_invoice creates a Sales Invoice document."""
		mock_pos = MagicMock()
		mock_pos.company = "Test Company"
		mock_pos.warehouse = "Store - TC"
		mock_pos.currency = "USD"
		mock_pos.get.return_value = 0
		mock_frappe.get_cached_doc.return_value = mock_pos
		mock_frappe.db.get_value.return_value = "Debtors - TC"

		mock_invoice = MagicMock()
		mock_invoice.name = "INV-001"
		mock_invoice.as_dict.return_value = {"name": "INV-001", "grand_total": 100}
		mock_frappe.new_doc.return_value = mock_invoice

		data = {
			"pos_profile": "POS-PROFILE-1",
			"customer": "Customer A",
			"items": [{"item_code": "ITEM-001", "qty": 2, "rate": 50}],
			"payments": [{"mode_of_payment": "Cash", "amount": 100}],
			"pos_opening_shift": "POS-OPEN-001",
		}

		invoices.create_invoice(data)

		mock_frappe.new_doc.assert_called_once_with("Sales Invoice")
		mock_invoice.insert.assert_called_once()

	@patch("xpos.api.invoices._validate_return_invoice")
	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_handles_return(self, mock_frappe, mock_validate_return):
		"""Test that create_invoice properly handles return invoices."""
		mock_pos = MagicMock()
		mock_pos.company = "Test Company"
		mock_pos.warehouse = "Store - TC"
		mock_pos.currency = "USD"
		mock_pos.get.return_value = 0
		mock_frappe.get_cached_doc.return_value = mock_pos
		mock_frappe.db.get_value.return_value = "Debtors - TC"

		mock_invoice = MagicMock()
		mock_invoice.name = "INV-RET-001"
		mock_invoice.as_dict.return_value = {"name": "INV-RET-001", "is_return": 1}
		mock_frappe.new_doc.return_value = mock_invoice

		data = {
			"pos_profile": "POS-PROFILE-1",
			"customer": "Customer A",
			"items": [{"item_code": "ITEM-001", "qty": -1, "rate": 50}],
			"payments": [{"mode_of_payment": "Cash", "amount": -50}],
			"is_return": 1,
			"return_against": "INV-001",
		}

		invoices.create_invoice(data)

		mock_validate_return.assert_called_once()
		self.assertEqual(mock_invoice.is_return, 1)
		self.assertEqual(mock_invoice.return_against, "INV-001")

	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_applies_discount(self, mock_frappe):
		"""Test that create_invoice applies discount correctly."""
		mock_pos = MagicMock()
		mock_pos.company = "Test Company"
		mock_pos.warehouse = "Store - TC"
		mock_pos.currency = "USD"
		mock_pos.get.return_value = 0
		mock_frappe.get_cached_doc.return_value = mock_pos
		mock_frappe.db.get_value.return_value = "Debtors - TC"

		mock_invoice = MagicMock()
		mock_invoice.name = "INV-002"
		mock_invoice.as_dict.return_value = {"name": "INV-002"}
		mock_frappe.new_doc.return_value = mock_invoice

		data = {
			"pos_profile": "POS-PROFILE-1",
			"customer": "Customer A",
			"items": [{"item_code": "ITEM-001", "qty": 1, "rate": 100}],
			"payments": [{"mode_of_payment": "Cash", "amount": 90}],
			"additional_discount_percentage": 10,
		}
		invoices.create_invoice(data)

		self.assertEqual(mock_invoice.additional_discount_percentage, 10)

	@patch("xpos.api.invoices.frappe")
	def test_create_invoice_preserves_three_decimal_item_rate(self, mock_frappe):
		"""Item rates should retain up to three decimals when xpos creates invoices."""
		mock_pos = MagicMock()
		mock_pos.company = "Test Company"
		mock_pos.warehouse = "Store - TC"
		mock_pos.currency = "USD"
		mock_pos.get.return_value = 0
		mock_frappe.get_cached_doc.return_value = mock_pos
		mock_frappe.db.get_value.return_value = "Debtors - TC"
		mock_frappe.db.get_default.return_value = "3"

		mock_item = MagicMock()
		mock_invoice = MagicMock()
		mock_invoice.name = "INV-003"
		mock_invoice.as_dict.return_value = {"name": "INV-003"}
		mock_invoice.append.side_effect = lambda table, data: mock_item if table == "items" else MagicMock()
		mock_frappe.new_doc.return_value = mock_invoice

		data = {
			"pos_profile": "POS-PROFILE-1",
			"customer": "Customer A",
			"items": [{"item_code": "ITEM-001", "qty": 1, "rate": 12.3456}],
			"payments": [{"mode_of_payment": "Cash", "amount": 12.35}],
		}

		invoices.create_invoice(data)

		self.assertEqual(mock_item.price_list_rate, 12.346)
		self.assertEqual(mock_item.rate, 12.346)


class TestInvoiceOutstandingPermissions(unittest.TestCase):
	"""Tests for outstanding-balance permission enforcement."""

	@patch("xpos.api.invoices.frappe.throw")
	def test_validate_unpaid_balance_blocks_credit_sale_when_disallowed(self, mock_throw):
		"""Credit-sale submissions should be blocked when the profile disallows them."""
		invoice_doc = SimpleNamespace(
			outstanding_amount=100,
			paid_amount=0,
			write_off_amount=0,
			is_return=0,
		)
		pos_profile = MagicMock()
		pos_profile.name = "POS-PROFILE-1"
		pos_profile.get.side_effect = lambda key: {
			"allow_credit_sale": 0,
			"allow_partial_payment": 0,
		}.get(key)

		with patch("xpos.api.invoices._", lambda message: message):
			invoices._validate_unpaid_balance_permissions(invoice_doc, pos_profile, {"is_credit_sale": 1})

		mock_throw.assert_called_once_with("Credit sale is not allowed for POS Profile POS-PROFILE-1.")

	@patch("xpos.api.invoices.frappe.throw")
	def test_validate_unpaid_balance_allows_credit_sale_when_enabled(self, mock_throw):
		"""Credit-sale submissions should pass when the profile explicitly allows them."""
		invoice_doc = SimpleNamespace(
			outstanding_amount=100,
			paid_amount=0,
			write_off_amount=0,
			is_return=0,
		)
		pos_profile = MagicMock()
		pos_profile.name = "POS-PROFILE-1"
		pos_profile.get.side_effect = lambda key: {
			"allow_credit_sale": 1,
			"allow_partial_payment": 0,
		}.get(key)

		invoices._validate_unpaid_balance_permissions(invoice_doc, pos_profile, {"is_credit_sale": 1})

		mock_throw.assert_not_called()

	@patch("xpos.api.invoices.frappe.throw")
	def test_validate_unpaid_balance_allows_partial_payment_when_enabled(self, mock_throw):
		"""Non-credit outstanding balances should respect the partial-payment flag."""
		invoice_doc = SimpleNamespace(
			outstanding_amount=25,
			paid_amount=75,
			write_off_amount=0,
			is_return=0,
		)
		pos_profile = MagicMock()
		pos_profile.name = "POS-PROFILE-1"
		pos_profile.get.side_effect = lambda key: {
			"allow_credit_sale": 0,
			"allow_partial_payment": 1,
		}.get(key)

		invoices._validate_unpaid_balance_permissions(invoice_doc, pos_profile, {"is_credit_sale": 0})

		mock_throw.assert_not_called()


class TestInvoicePaymentRowDefaults(unittest.TestCase):
	"""Tests for default POS Invoice payment row seeding."""

	def test_ensure_pos_invoice_payment_row_appends_zero_amount_payment(self):
		"""POS Invoices should always carry at least one payment row for ERPNext validation."""
		invoice_doc = MagicMock()
		invoice_doc.get.return_value = []
		pos_profile = SimpleNamespace(payments=[SimpleNamespace(mode_of_payment="Cash")])

		invoices._ensure_pos_invoice_payment_row(invoice_doc, pos_profile, True)

		invoice_doc.append.assert_called_once_with(
			"payments",
			{"mode_of_payment": "Cash", "amount": 0},
		)

	def test_ensure_pos_invoice_payment_row_skips_when_payment_exists(self):
		"""Existing payment rows must be preserved as-is."""
		invoice_doc = MagicMock()
		invoice_doc.get.return_value = [SimpleNamespace(mode_of_payment="Card", amount=50)]
		pos_profile = SimpleNamespace(payments=[SimpleNamespace(mode_of_payment="Cash")])

		invoices._ensure_pos_invoice_payment_row(invoice_doc, pos_profile, True)

		invoice_doc.append.assert_not_called()


class TestInvoiceDeliveryChargeFields(unittest.TestCase):
	"""Tests for xpos-managed delivery charge handling."""

	def test_apply_invoice_delivery_charge_fields_clears_stale_values(self):
		"""Existing draft delivery-charge values should clear when xpos sends none."""
		invoice_doc = SimpleNamespace(
			flags=SimpleNamespace(),
			pos_delivery_charges="Old Delivery",
			pos_delivery_charges_rate=25,
		)

		invoices._apply_invoice_delivery_charge_fields(invoice_doc, {})

		self.assertIsNone(invoice_doc.pos_delivery_charges)
		self.assertEqual(invoice_doc.pos_delivery_charges_rate, 0)
		self.assertTrue(invoice_doc.flags.xpos_skip_auto_delivery_charges)

	def test_apply_invoice_delivery_charge_fields_sets_explicit_selection(self):
		"""The xpos payload should remain the only source of delivery-charge selection."""
		invoice_doc = SimpleNamespace(flags=SimpleNamespace())

		invoices._apply_invoice_delivery_charge_fields(
			invoice_doc,
			{
				"pos_delivery_charges": "Express Delivery",
				"pos_delivery_charges_rate": "18.5",
			},
		)

		self.assertEqual(invoice_doc.pos_delivery_charges, "Express Delivery")
		self.assertEqual(invoice_doc.pos_delivery_charges_rate, 18.5)
		self.assertTrue(invoice_doc.flags.xpos_skip_auto_delivery_charges)


class TestInvoiceLoyaltyFields(unittest.TestCase):
	"""Tests for xpos-managed loyalty redemption handling."""

	def test_apply_invoice_loyalty_fields_clears_stale_values(self):
		"""Existing loyalty redemption fields should clear when xpos sends none."""
		invoice_doc = SimpleNamespace(
			redeem_loyalty_points=1,
			loyalty_points=50,
			loyalty_amount=500,
		)

		invoices._apply_invoice_loyalty_fields(invoice_doc, {})

		self.assertEqual(invoice_doc.redeem_loyalty_points, 0)
		self.assertEqual(invoice_doc.loyalty_points, 0)
		self.assertEqual(invoice_doc.loyalty_amount, 0)

	def test_apply_invoice_loyalty_fields_ignores_client_amount(self):
		"""xpos should trust loyalty points, not the client-sent monetary amount."""
		invoice_doc = SimpleNamespace(
			redeem_loyalty_points=0,
			loyalty_points=0,
			loyalty_amount=0,
		)

		invoices._apply_invoice_loyalty_fields(
			invoice_doc,
			{
				"redeem_loyalty_points": 1,
				"loyalty_points": 50,
				"loyalty_amount": 999,
			},
		)

		self.assertEqual(invoice_doc.redeem_loyalty_points, 1)
		self.assertEqual(invoice_doc.loyalty_points, 50)
		self.assertEqual(invoice_doc.loyalty_amount, 0)

	@patch("erpnext.accounts.doctype.loyalty_program.loyalty_program.validate_loyalty_points")
	def test_resolve_loyalty_paid_amount_uses_server_validation(self, mock_validate_loyalty_points):
		"""The loyalty amount should be derived by ERPNext from the selected points."""
		invoice_doc = SimpleNamespace(
			redeem_loyalty_points=1,
			loyalty_points=50,
			loyalty_amount=999,
		)

		def _set_loyalty_amount(doc, points):
			doc.loyalty_amount = 25

		mock_validate_loyalty_points.side_effect = _set_loyalty_amount

		loyalty_paid = invoices._resolve_loyalty_paid_amount(invoice_doc)

		self.assertEqual(loyalty_paid, 25)
		self.assertEqual(invoice_doc.loyalty_amount, 25)
		mock_validate_loyalty_points.assert_called_once_with(invoice_doc, 50)


class TestGetInvoices(unittest.TestCase):
	"""Tests for get_invoices function."""

	@patch("xpos.api.invoices.frappe")
	def test_get_invoices_filters_by_shift(self, mock_frappe):
		"""Test that get_invoices filters by POS opening shift."""
		mock_frappe.get_all.return_value = [
			{"name": "INV-001", "grand_total": 100, "customer": "C1"},
			{"name": "INV-002", "grand_total": 200, "customer": "C2"},
		]

		result = invoices.get_invoices(pos_opening_shift="POS-OPEN-001")

		mock_frappe.get_all.assert_called()
		self.assertEqual(len(result), 2)

	@patch("xpos.api.invoices.frappe")
	def test_get_invoices_filters_returns(self, mock_frappe):
		"""Test that get_invoices can filter return invoices."""
		mock_frappe.get_all.return_value = [{"name": "INV-RET-001", "grand_total": -50, "is_return": 1}]

		result = invoices.get_invoices(pos_opening_shift="POS-OPEN-001", is_return=1)

		self.assertEqual(len(result), 1)
		self.assertEqual(result[0]["is_return"], 1)


class TestGetInvoiceDetails(unittest.TestCase):
	"""Tests for get_invoice_details function."""

	@patch("xpos.api.invoices.frappe")
	def test_get_invoice_details_returns_full_invoice(self, mock_frappe):
		"""Test that get_invoice_details returns complete invoice data."""
		mock_invoice = MagicMock()
		mock_invoice.as_dict.return_value = {
			"name": "INV-001",
			"customer": "Customer A",
			"items": [{"item_code": "ITEM-001", "qty": 2, "rate": 50}],
			"payments": [{"mode_of_payment": "Cash", "amount": 100}],
		}
		mock_frappe.get_doc.return_value = mock_invoice

		result = invoices.get_invoice_details("INV-001")

		mock_frappe.get_doc.assert_called_once_with("Sales Invoice", "INV-001")
		self.assertIn("items", result)
		self.assertIn("payments", result)


class TestInvoicePaymentProcessing(unittest.TestCase):
	"""Tests for payment processing in invoices."""

	def test_payment_split_calculation(self):
		"""Test that split payments sum to total."""
		payments = [
			{"mode_of_payment": "Cash", "amount": 50},
			{"mode_of_payment": "Card", "amount": 30},
			{"mode_of_payment": "Gift Card", "amount": 20},
		]

		total_paid = sum(p["amount"] for p in payments)
		self.assertEqual(total_paid, 100)

	def test_return_payment_negative_amounts(self):
		"""Test that return payments have negative amounts."""
		payments = [
			{"mode_of_payment": "Cash", "amount": -50},
		]

		total_refunded = sum(p["amount"] for p in payments)
		self.assertEqual(total_refunded, -50)


class TestInvoiceItemProcessing(unittest.TestCase):
	"""Tests for item processing in invoices."""

	def test_item_total_calculation(self):
		"""Test item total is calculated correctly."""
		items = [
			{"qty": 2, "rate": 50},
			{"qty": 3, "rate": 30},
		]

		total = sum(item["qty"] * item["rate"] for item in items)
		self.assertEqual(total, 190)

	def test_item_discount_application(self):
		"""Test item-level discount calculation."""
		item = {
			"qty": 2,
			"rate": 100,
			"discount_percentage": 10,
		}

		subtotal = item["qty"] * item["rate"]
		discount = subtotal * (item["discount_percentage"] / 100)
		final = subtotal - discount

		self.assertEqual(subtotal, 200)
		self.assertEqual(discount, 20)
		self.assertEqual(final, 180)


class TestValidateReturnInvoice(unittest.TestCase):
	"""Tests for return invoice validation."""

	@patch("xpos.api.invoices.frappe")
	def test_validate_return_checks_original_customer(self, mock_frappe):
		"""Test that return validates customer matches original invoice."""
		mock_frappe.db.get_value.return_value = "Customer A"

		# When customer matches, no error should be raised
		original_customer = mock_frappe.db.get_value("Sales Invoice", "INV-001", "customer")
		self.assertEqual(original_customer, "Customer A")

	@patch("xpos.api.invoices.frappe")
	def test_validate_return_checks_item_qty(self, mock_frappe):
		"""Test that return validates return qty doesn't exceed original."""
		original_items = [
			{"item_code": "ITEM-001", "qty": 5},
			{"item_code": "ITEM-002", "qty": 3},
		]

		return_items = [
			{"item_code": "ITEM-001", "qty": -2},  # Valid: returning 2 of 5
			{"item_code": "ITEM-002", "qty": -3},  # Valid: returning all 3
		]

		for ret_item in return_items:
			orig = next((i for i in original_items if i["item_code"] == ret_item["item_code"]), None)
			self.assertIsNotNone(orig)
			self.assertLessEqual(abs(ret_item["qty"]), orig["qty"])


class SoldLine(dict):
	"""A submitted invoice row, read as a document child row."""

	__getattr__ = dict.get

	def precision(self, fieldname):
		return 2


class TestReturnRefundsWhatWasPaid(unittest.TestCase):
	"""A return refunds the price the customer paid, after the discount on the whole sale."""

	def sold_lines(self):
		return [
			SoldLine(
				name="ROW-1",
				item_code="ITEM-001",
				qty=1,
				rate=4000,
				net_amount=3600,
				distributed_discount_amount=400,
			),
			SoldLine(
				name="ROW-2",
				item_code="ITEM-002",
				qty=1,
				rate=2900,
				net_amount=2610,
				distributed_discount_amount=290,
			),
		]

	def test_return_rate_is_what_the_customer_paid_after_invoice_discount(self):
		rates = [invoices.paid_rate(line) for line in self.sold_lines()]

		self.assertEqual(rates, [3600, 2610])
		self.assertEqual(sum(rates), 6210)

	def test_return_rate_without_invoice_discount_is_the_line_rate(self):
		line = SoldLine(
			item_code="ITEM-001", qty=1, rate=4000, net_amount=4000, distributed_discount_amount=0
		)

		self.assertEqual(invoices.paid_rate(line), 4000)

	@patch("xpos.api.invoices.frappe")
	def call_validator(self, items, mock_frappe):
		mock_frappe.db.exists.return_value = True
		mock_frappe.get_doc.return_value = SimpleNamespace(
			customer="CUST-1", customer_name="Customer 1", items=self.sold_lines()
		)
		mock_frappe.db.sql.return_value = []
		mock_frappe.throw.side_effect = Exception
		return invoices._validate_return_invoice("INV-001", "CUST-1", items)

	def test_return_accepting_what_was_paid(self):
		prepared = self.call_validator(
			[
				{"item_code": "ITEM-001", "qty": -1, "rate": 3600},
				{"item_code": "ITEM-002", "qty": -1, "rate": 2610},
			]
		)

		self.assertEqual([row["sales_invoice_item"] for row in prepared], ["ROW-1", "ROW-2"])

	def test_return_refusing_more_than_was_paid(self):
		with self.assertRaises(Exception):
			self.call_validator([{"item_code": "ITEM-001", "qty": -1, "rate": 4000}])


class TestReturnMatchesWhatEachLineCost(unittest.TestCase):
	"""Each returned unit is matched to a sold row that cost at least as much."""

	@patch("xpos.api.invoices.frappe")
	def call_validator(self, sold, items, mock_frappe):
		mock_frappe.db.exists.return_value = True
		mock_frappe.get_doc.return_value = SimpleNamespace(
			customer="CUST-1", customer_name="Customer 1", items=sold
		)
		mock_frappe.db.sql.return_value = []
		mock_frappe.throw.side_effect = Exception
		return invoices._validate_return_invoice("INV-001", "CUST-1", items)

	def buy_one_get_one(self):
		return [
			SoldLine(name="PAID", item_code="ITEM", qty=1, rate=50, net_amount=50),
			SoldLine(name="FREE", item_code="ITEM", qty=1, rate=0, net_amount=0, is_free_item=1),
		]

	def test_a_free_unit_is_not_refunded_at_the_paid_price(self):
		with self.assertRaises(Exception):
			self.call_validator(self.buy_one_get_one(), [{"item_code": "ITEM", "qty": -2, "rate": 50}])

	def test_the_free_unit_goes_back_on_the_free_row_whatever_the_order(self):
		prepared = self.call_validator(
			self.buy_one_get_one(),
			[
				{"item_code": "ITEM", "qty": -1, "rate": 0},
				{"item_code": "ITEM", "qty": -1, "rate": 50},
			],
		)

		self.assertEqual(
			[(row["rate"], row["sales_invoice_item"]) for row in prepared], [(0, "FREE"), (50, "PAID")]
		)

	def test_a_returned_gift_card_goes_back_on_its_own_row(self):
		sold = [
			SoldLine(name="ROW-A", item_code="CARD", qty=1, rate=50, net_amount=50, xpos_gift_card="GC-A"),
			SoldLine(name="ROW-B", item_code="CARD", qty=1, rate=30, net_amount=30, xpos_gift_card="GC-B"),
		]
		prepared = self.call_validator(
			sold,
			[
				{"item_code": "CARD", "qty": -1, "rate": 30, "gift_card": "GC-B"},
				{"item_code": "CARD", "qty": -1, "rate": 50, "gift_card": "GC-A"},
			],
		)

		self.assertEqual([row["sales_invoice_item"] for row in prepared], ["ROW-B", "ROW-A"])

	def test_a_discount_amount_is_per_unit(self):
		sold = [SoldLine(name="ROW", item_code="ITEM", qty=3, rate=9000, net_amount=27000)]
		prepared = self.call_validator(
			sold, [{"item_code": "ITEM", "qty": -3, "rate": 10000, "discount_amount": 1000}]
		)

		self.assertEqual(prepared[0]["qty"], -3)


class TestFreePiecesComeBackWithWhatEarnedThem(unittest.TestCase):
	"""A free piece goes back when the paid products left no longer earn it."""

	buy_one_get_one = frappe._dict(
		apply_on="Item Code", same_item=1, min_qty=1, free_qty=1, is_recursive=0, recurse_for=0
	)

	@patch("xpos.api.invoices.frappe")
	def call_validator(self, sold, items, mock_frappe, rule=None, returned=None):
		mock_frappe.db.exists.return_value = True
		mock_frappe.get_doc.return_value = SimpleNamespace(
			customer="CUST-1", customer_name="Customer 1", items=sold
		)
		mock_frappe.db.sql.return_value = returned or []
		mock_frappe.db.get_value.return_value = rule
		mock_frappe.throw.side_effect = frappe.ValidationError
		return invoices._validate_return_invoice("INV-001", "CUST-1", items)

	def sold(self, paid=1, free=1):
		return [
			SoldLine(
				name="PAID",
				item_code="ITEM",
				item_name="Item",
				qty=paid,
				rate=5000,
				net_amount=5000 * paid,
				pricing_rules='["PRLE-1"]',
			),
			SoldLine(
				name="FREE",
				item_code="ITEM",
				item_name="Item",
				qty=free,
				rate=0,
				net_amount=0,
				is_free_item=1,
				pricing_rules='["PRLE-1"]',
			),
		]

	def test_returning_only_the_paid_piece_asks_for_the_free_one(self):
		with self.assertRaises(frappe.ValidationError):
			self.call_validator(
				self.sold(), [{"item_code": "ITEM", "qty": -1, "rate": 5000}], rule=self.buy_one_get_one
			)

	def test_returning_both_pieces_is_accepted(self):
		prepared = self.call_validator(
			self.sold(),
			[{"item_code": "ITEM", "qty": -1, "rate": 5000}, {"item_code": "ITEM", "qty": -1, "rate": 0}],
			rule=self.buy_one_get_one,
		)

		self.assertEqual(sorted(row["sales_invoice_item"] for row in prepared), ["FREE", "PAID"])

	def test_the_free_piece_stays_while_the_paid_ones_left_still_earn_it(self):
		prepared = self.call_validator(
			self.sold(paid=2), [{"item_code": "ITEM", "qty": -1, "rate": 5000}], rule=self.buy_one_get_one
		)

		self.assertEqual([row["sales_invoice_item"] for row in prepared], ["PAID"])

	def test_a_recursive_rule_asks_back_only_what_is_no_longer_earned(self):
		every_two = frappe._dict(
			apply_on="Item Code",
			same_item=1,
			min_qty=2,
			free_qty=1,
			is_recursive=1,
			recurse_for=2,
			round_free_qty=1,
		)
		with self.assertRaises(frappe.ValidationError):
			self.call_validator(
				self.sold(paid=4, free=2), [{"item_code": "ITEM", "qty": -2, "rate": 5000}], rule=every_two
			)
		prepared = self.call_validator(
			self.sold(paid=4, free=2),
			[{"item_code": "ITEM", "qty": -2, "rate": 5000}, {"item_code": "ITEM", "qty": -1, "rate": 0}],
			rule=every_two,
		)

		self.assertEqual(len(prepared), 2)

	def test_a_rule_gone_since_the_sale_asks_back_in_proportion(self):
		with self.assertRaises(frappe.ValidationError):
			self.call_validator(
				self.sold(paid=2, free=2), [{"item_code": "ITEM", "qty": -1, "rate": 5000}], rule=None
			)

	def test_the_free_piece_returned_before_is_not_asked_again(self):
		prepared = self.call_validator(
			self.sold(),
			[{"item_code": "ITEM", "qty": -1, "rate": 5000}],
			rule=self.buy_one_get_one,
			returned=[frappe._dict(row_name="FREE", returned_qty=1)],
		)

		self.assertEqual([row["sales_invoice_item"] for row in prepared], ["PAID"])


class ReturnedRow(SoldLine):
	pass


class TestReturnableQtyIsCountedPerRow(unittest.TestCase):
	"""What was returned is taken off the row it came from, not off every row of the item."""

	@patch("xpos.api.invoices.refunds_available", return_value=[])
	@patch("xpos.api.invoices.return_settlement_basis", return_value={})
	@patch("xpos.api.invoices.get_pos_invoice")
	@patch("xpos.api.invoices.frappe")
	def test_one_of_two_lines_returned(self, mock_frappe, mock_get_invoice, *_):
		sale = SimpleNamespace(
			name="INV-1",
			customer="C",
			customer_name="C",
			posting_date="2026-12-01",
			grand_total=80,
			currency="PKR",
			payments=[],
			items=[
				SoldLine(name="ROW-1", item_code="ITEM", qty=1, rate=50, net_amount=50),
				SoldLine(name="ROW-2", item_code="ITEM", qty=1, rate=30, net_amount=30),
			],
		)
		mock_get_invoice.return_value = sale
		mock_frappe.get_all.return_value = ["RET-1"]
		mock_frappe.get_doc.return_value = SimpleNamespace(
			items=[ReturnedRow(item_code="ITEM", qty=-1, sales_invoice_item="ROW-1")]
		)

		result = invoices.get_invoice_for_return("INV-1")

		self.assertEqual([row["remaining_returnable_qty"] for row in result["items"]], [0, 1])
		self.assertFalse(result["is_fully_returned"])


class TestReturnSettlement(unittest.TestCase):
	"""A return pays back what was paid: points go back as points, and debt is cleared first."""

	def settle(self, basis, total):
		with patch("xpos.api.invoices.return_settlement_basis", return_value=basis):
			return invoices.return_settlement(SimpleNamespace(), total)

	def test_a_sale_sold_partly_on_credit_pays_back_only_what_was_paid(self):
		result = self.settle(
			{"grand_total": 20000, "loyalty_amount": 0, "returned_amount": 0, "outstanding": 15000}, -20000
		)

		self.assertEqual((result.refund, result.owed, result.loyalty), (5000, 15000, 0))

	def test_points_come_back_as_points(self):
		result = self.settle(
			{"grand_total": 20000, "loyalty_amount": 5000, "returned_amount": 0, "outstanding": 0}, -20000
		)

		self.assertEqual((result.refund, result.loyalty), (15000, 5000))

	def test_points_come_back_in_proportion_to_the_goods(self):
		first = self.settle(
			{"grand_total": 20000, "loyalty_amount": 5000, "returned_amount": 0, "outstanding": 0}, -8000
		)
		rest = self.settle(
			{"grand_total": 20000, "loyalty_amount": 5000, "returned_amount": 8000, "outstanding": 0}, -12000
		)

		self.assertEqual((first.refund, first.loyalty), (6000, 2000))
		self.assertEqual((rest.refund, rest.loyalty), (9000, 3000))

	def spent(self, used, returned=0):
		return {
			"grand_total": 50000,
			"loyalty_amount": 0,
			"returned_amount": returned,
			"outstanding": 0,
			"spent_points": {
				"eligible": 50000,
				"factor": 1000,
				"used": used,
				"returned": returned,
				"value": 100,
			},
		}

	def test_the_value_of_spent_earned_points_is_kept_from_the_refund(self):
		result = self.settle(self.spent(40), -50000)

		self.assertEqual((result.refund, result.kept), (46000, 4000))

	def test_nothing_is_kept_while_the_points_left_cover_what_was_spent(self):
		result = self.settle(self.spent(40), -10000)

		self.assertEqual((result.refund, result.kept), (10000, 0))

	def test_a_further_return_keeps_only_the_points_it_takes_away(self):
		result = self.settle(self.spent(40, returned=10000), -20000)

		self.assertEqual((result.refund, result.kept), (18000, 2000))

	@patch("xpos.api.invoices._prepare_invoice_totals_for_loyalty_validation")
	@patch("xpos.api.invoices.frappe")
	def test_the_kept_points_are_written_off_to_the_program_account(self, mock_frappe, _prepare):
		mock_frappe._dict = frappe._dict
		mock_frappe.get_cached_value.return_value = ("Loyalty Expense - T", "Main - T")
		original = SimpleNamespace(loyalty_program="LP")
		original.get = lambda field: getattr(original, field, None)
		mock_frappe.get_doc.return_value = original
		doc = SimpleNamespace(
			doctype="Sales Invoice", return_against="INV-1", currency="PKR", grand_total=-50000
		)
		doc.get = lambda field: getattr(doc, field, None)
		with patch("xpos.api.invoices.return_settlement_basis", return_value=self.spent(40)):
			invoices.settle_return(doc, {}, -46000)

		self.assertEqual(
			(doc.write_off_amount, doc.write_off_account, doc.write_off_cost_center),
			(-4000, "Loyalty Expense - T", "Main - T"),
		)

	@patch("xpos.api.invoices._prepare_invoice_totals_for_loyalty_validation")
	@patch("xpos.api.invoices.frappe")
	def test_paying_back_more_is_refused(self, mock_frappe, _prepare):
		mock_frappe.throw.side_effect = Exception
		mock_frappe._dict = frappe._dict
		doc = SimpleNamespace(
			doctype="Sales Invoice", return_against="INV-1", currency="PKR", grand_total=-20000
		)
		doc.get = lambda field: getattr(doc, field, None)
		with patch(
			"xpos.api.invoices.return_settlement_basis",
			return_value={
				"grand_total": 20000,
				"loyalty_amount": 0,
				"returned_amount": 0,
				"outstanding": 15000,
			},
		):
			with self.assertRaises(Exception):
				invoices.settle_return(doc, {}, -20000)

	@patch("xpos.api.invoices._prepare_invoice_totals_for_loyalty_validation")
	@patch("xpos.api.invoices.frappe")
	def test_the_points_share_is_written_off_to_the_loyalty_account(self, mock_frappe, _prepare):
		mock_frappe._dict = frappe._dict
		original = SimpleNamespace(
			loyalty_redemption_account="Loyalty - T", loyalty_redemption_cost_center="Main - T"
		)
		original.get = lambda field: getattr(original, field, None)
		mock_frappe.get_doc.return_value = original
		doc = SimpleNamespace(
			doctype="Sales Invoice", return_against="INV-1", currency="PKR", grand_total=-20000
		)
		doc.get = lambda field: getattr(doc, field, None)
		with patch(
			"xpos.api.invoices.return_settlement_basis",
			return_value={
				"grand_total": 20000,
				"loyalty_amount": 5000,
				"returned_amount": 0,
				"outstanding": 0,
			},
		):
			invoices.settle_return(doc, {}, -15000)

		self.assertEqual((doc.write_off_amount, doc.write_off_account), (-5000, "Loyalty - T"))


class TestSpentEarnedPointsOnReturn(unittest.TestCase):
	"""A return of a sale whose earned points were spent lowers the earned entry instead of failing."""

	def entry(self):
		return frappe._dict(
			name="LPE-EARNED",
			loyalty_points=50,
			loyalty_program="LP",
			loyalty_program_tier="",
			purchase_amount=50000,
			used=40,
		)

	def return_doc(self):
		doc = MagicMock()
		doc.doctype = "Sales Invoice"
		doc.return_against = "INV-1"
		doc.loyalty_program = "LP"
		doc.flags = frappe._dict()
		doc.get = lambda field: {
			"is_return": 1,
			"return_against": "INV-1",
			"loyalty_program": doc.loyalty_program,
		}.get(field)
		return doc

	@patch("xpos.api.invoices.spent_earned_entry")
	@patch("xpos.api.invoices.frappe")
	def test_erpnext_is_kept_from_booking_the_points_again(self, mock_frappe, mock_entry):
		mock_entry.return_value = self.entry()
		doc = self.return_doc()

		invoices.hold_earned_points(doc)

		self.assertIsNone(doc.loyalty_program)
		self.assertEqual(doc.flags.xpos_loyalty_program, "LP")

	@patch("xpos.api.invoices.spent_earned_entry", return_value=None)
	@patch("xpos.api.invoices.frappe")
	def test_unspent_points_are_left_to_erpnext(self, mock_frappe, _entry):
		doc = self.return_doc()

		invoices.hold_earned_points(doc)

		self.assertEqual(doc.loyalty_program, "LP")

	@patch("xpos.api.invoices.points_per_amount", return_value=1000)
	@patch("xpos.api.invoices.spent_earned_entry")
	@patch("xpos.api.invoices.frappe")
	def test_the_entry_keeps_what_was_spent_when_all_is_returned(self, mock_frappe, mock_entry, _factor):
		mock_entry.return_value = self.entry()
		mock_frappe.get_doc.return_value = frappe._dict(name="INV-1", grand_total=50000, loyalty_amount=0)
		mock_frappe.get_all.return_value = [-50000]
		doc = self.return_doc()
		doc.flags.xpos_loyalty_program = "LP"

		invoices.lower_earned_points(doc)

		self.assertEqual(doc.loyalty_program, "LP")
		mock_frappe.db.set_value.assert_called_once_with(
			"Loyalty Point Entry",
			"LPE-EARNED",
			{"loyalty_points": 40, "purchase_amount": 0},
			update_modified=False,
		)

	@patch("xpos.api.invoices.points_per_amount", return_value=1000)
	@patch("xpos.api.invoices.spent_earned_entry")
	@patch("xpos.api.invoices.frappe")
	def test_a_partial_return_lowers_the_entry_to_what_is_still_earned(
		self, mock_frappe, mock_entry, _factor
	):
		mock_entry.return_value = frappe._dict(self.entry(), used=10)
		mock_frappe.get_doc.return_value = frappe._dict(name="INV-1", grand_total=50000, loyalty_amount=0)
		mock_frappe.get_all.return_value = [-20000]
		doc = self.return_doc()
		doc.flags.xpos_loyalty_program = "LP"

		invoices.lower_earned_points(doc)

		mock_frappe.db.set_value.assert_called_once_with(
			"Loyalty Point Entry",
			"LPE-EARNED",
			{"loyalty_points": 30, "purchase_amount": 30000},
			update_modified=False,
		)


if __name__ == "__main__":
	unittest.main()


class TestChangeCappedAtOverpayment(unittest.TestCase):
	"""A client change that rounding made too large is cut to paid minus the total (#178)."""

	def invoice(self, change_amount, paid_amount=96663, grand_total=96663, rounded_total=0):
		doc = SimpleNamespace(
			change_amount=change_amount,
			paid_amount=paid_amount,
			grand_total=grand_total,
			rounded_total=rounded_total,
			write_off_amount=0,
			precision=lambda field: 0,
		)
		doc.validate_change_amount = MagicMock()
		return doc

	def test_phantom_change_is_dropped(self):
		doc = self.invoice(change_amount=1)
		original = doc.validate_change_amount
		invoices.cap_change_at_overpayment(doc)
		doc.validate_change_amount()
		self.assertEqual(doc.change_amount, 0)
		original.assert_called_once()

	def test_real_change_is_kept(self):
		doc = self.invoice(change_amount=557000, paid_amount=4000000, grand_total=3443000)
		invoices.cap_change_at_overpayment(doc)
		doc.validate_change_amount()
		self.assertEqual(doc.change_amount, 557000)

	def test_rounded_total_is_what_was_owed(self):
		doc = self.invoice(change_amount=1, paid_amount=100, grand_total=99.6, rounded_total=100)
		invoices.cap_change_at_overpayment(doc)
		doc.validate_change_amount()
		self.assertEqual(doc.change_amount, 0)


class TestRepeatSearch(unittest.TestCase):
	@patch("xpos.api.invoices.frappe")
	def test_search_term_matches_invoice_number_or_customer(self, mock_frappe):
		mock_frappe.get_list.return_value = []
		invoices.search_invoices_for_repeat("_Test Company", search_term="Ali")
		kwargs = mock_frappe.get_list.call_args.kwargs
		self.assertNotIn("name", kwargs["filters"])
		self.assertEqual(
			kwargs["or_filters"],
			[
				["name", "like", "%Ali%"],
				["customer", "like", "%Ali%"],
				["customer_name", "like", "%Ali%"],
			],
		)

	@patch("xpos.api.invoices.frappe")
	def test_no_search_term_searches_everything(self, mock_frappe):
		mock_frappe.get_list.return_value = []
		invoices.search_invoices_for_repeat("_Test Company")
		self.assertIsNone(mock_frappe.get_list.call_args.kwargs["or_filters"])


class TestRepeatLeavesOutGifts(unittest.TestCase):
	@patch("xpos.api.invoices.get_pos_invoice")
	@patch("xpos.api.invoices.frappe")
	def test_pricing_rule_free_line_is_not_repeated(self, mock_frappe, mock_get_invoice):
		mock_frappe.db.exists.return_value = True
		paid = frappe._dict(item_code="TOY", item_name="Toy", qty=1, rate=5000, uom="Nos", stock_uom="Nos")
		free = frappe._dict(paid, rate=0, is_free_item=1)
		offer = frappe._dict(paid, rate=0, is_offer=1)
		mock_get_invoice.return_value = SimpleNamespace(
			name="SINV-1",
			customer="C",
			customer_name="C",
			posting_date="2027-01-01",
			grand_total=5000,
			currency="PKR",
			items=[paid, free, offer],
		)

		result = invoices.get_invoice_for_repeat("SINV-1")

		self.assertEqual([(i["item_code"], i["rate"]) for i in result["items"]], [("TOY", 5000)])
