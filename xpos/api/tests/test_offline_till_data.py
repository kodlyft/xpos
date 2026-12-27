# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""What an offline till saves and resends: the scale label layout and purchase orders."""

import unittest
from unittest.mock import MagicMock, patch

import frappe
from frappe import _dict

from xpos.startup import boot
from xpos.x_pos.api import purchase_orders

PROFILE = _dict(name="Till 1", company="Acme", warehouse="Stores")


class TestScaleLabelLayoutForTheTill(unittest.TestCase):
	def test_the_page_carries_the_scale_label_layout(self):
		bootinfo = _dict()
		settings = _dict(prefix=" 2 ", item_code_starting_digit=2, item_code_total_digits=6)
		with (
			patch.object(boot.frappe, "session", _dict(user="cashier@example.com")),
			patch.object(boot.frappe, "get_all", return_value=[]),
			patch.object(boot.frappe, "get_single", return_value={}),
			patch.object(boot.frappe, "get_roles", return_value=[]),
			patch.object(boot, "get_item_search_settings", return_value={}),
			patch.object(boot, "get_number_format_settings", return_value={}),
			patch.object(boot, "get_current_user_permissions", return_value={}),
			patch.object(boot, "can_manage_role_permissions", return_value=False),
			patch.object(boot, "get_scale_barcode_settings", return_value=settings),
		):
			boot.extend_bootinfo(bootinfo)
		self.assertEqual(bootinfo.xpos_scale_barcode["prefix"], "2")
		self.assertEqual(bootinfo.xpos_scale_barcode["item_code_starting_digit"], 2)
		self.assertEqual(bootinfo.xpos_scale_barcode["weight_total_digits"], 0)


class TestPurchaseOrderSentTwice(unittest.TestCase):
	def payload(self, **extra):
		return {
			"local_id": "po_abc",
			"pos_profile": "Till 1",
			"supplier": "SUP-1",
			"items": [{"item_code": "RICE", "qty": 2, "rate": 5}],
			**extra,
		}

	def linked_rows(self, doctype, **kwargs):
		if doctype == "Item":
			return [_dict(name="RICE", item_name="Rice", stock_uom="Kg")]
		return {"Purchase Receipt Item": ["PR-1"], "Purchase Invoice Item": []}.get(doctype, [])

	def test_an_order_already_created_for_the_local_id_is_answered_again(self):
		with (
			patch.object(
				purchase_orders, "resolve_pos_profile", return_value=MagicMock(as_dict=lambda: PROFILE)
			),
			patch.object(purchase_orders, "ensure_allowed"),
			patch.object(purchase_orders.frappe.db, "get_value", return_value="PO-1") as get_value,
			patch.object(purchase_orders.frappe, "get_all", side_effect=self.linked_rows),
			patch.object(purchase_orders.frappe, "get_doc") as get_doc,
		):
			result = purchase_orders.create_purchase_order(self.payload())

		get_value.assert_called_once_with("Purchase Order", {"xpos_local_id": "po_abc"}, "name")
		get_doc.assert_not_called()
		self.assertEqual(
			result, {"purchase_order": "PO-1", "purchase_receipt": "PR-1", "purchase_invoice": None}
		)

	def test_a_second_request_that_loses_the_race_returns_the_first_order(self):
		po_doc = MagicMock(items=[_dict(item_code="RICE")])
		po_doc.save.side_effect = frappe.DuplicateEntryError
		lookups = iter([None, "PO-7"])
		real_get_value = frappe.db.get_value

		def get_value(doctype, *args, **kwargs):
			if doctype == "Purchase Order":
				return next(lookups)
			return real_get_value(doctype, *args, **kwargs)

		with (
			patch.object(
				purchase_orders, "resolve_pos_profile", return_value=MagicMock(as_dict=lambda: PROFILE)
			),
			patch.object(purchase_orders, "ensure_allowed"),
			patch.object(purchase_orders, "resolve_supplier", return_value="SUP-1"),
			patch.object(purchase_orders, "get_price_list", return_value="Standard Buying"),
			patch.object(purchase_orders, "resolve_purchase_uom", return_value=("Kg", "Kg", 1)),
			patch.object(purchase_orders, "build_purchase_taxes", return_value=[]),
			patch.object(purchase_orders.frappe.db, "get_value", side_effect=get_value),
			patch.object(purchase_orders.frappe, "get_value", return_value="USD"),
			patch.object(purchase_orders.frappe, "get_all", side_effect=self.linked_rows),
			patch.object(
				purchase_orders.frappe,
				"get_doc",
				side_effect=lambda doc, *a: po_doc
				if isinstance(doc, dict)
				else _dict(default_currency="USD"),
			) as get_doc,
		):
			result = purchase_orders.create_purchase_order(self.payload(transaction_date="2026-12-27"))

		self.assertEqual(get_doc.call_args_list[-1].args[0]["xpos_local_id"], "po_abc")
		po_doc.submit.assert_not_called()
		self.assertEqual(result["purchase_order"], "PO-7")
