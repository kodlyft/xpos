# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""What an offline till saves and resends: item barcodes, scale settings and purchase orders."""

import unittest
from unittest.mock import MagicMock, patch

import frappe
from frappe import _dict

from xpos.api import items
from xpos.startup import boot
from xpos.x_pos.api import purchase_orders

PROFILE = _dict(name="Till 1", company="Acme", warehouse="Stores")


class TestItemBarcodesForTheTill(unittest.TestCase):
	def run_get_pos_items(self, **kwargs):
		pos = MagicMock(warehouse="Stores", item_groups=[], selling_price_list="Standard Selling")
		pos.get.return_value = None
		rows = [_dict(item_code="SOAP", item_name="Soap"), _dict(item_code="RICE", item_name="Rice")]
		barcodes = [
			_dict(item_code="SOAP", barcode="111", uom="Nos"),
			_dict(item_code="SOAP", barcode="222", uom="Box"),
		]
		with (
			patch.object(items.frappe, "get_cached_doc", return_value=pos),
			patch.object(items.frappe, "get_list", return_value=rows),
			patch.object(items.frappe, "get_all", return_value=barcodes) as get_all,
			patch.object(items, "get_item_search_settings", return_value={"item_search_limit": 0}),
			patch.object(items, "get_invoice_type", return_value="Sales Invoice"),
			patch.object(items, "get_line_rate", return_value=2),
			patch.object(items, "get_stock_qty_map", return_value={}),
		):
			return items.get_pos_items("Till 1", **kwargs), get_all

	def test_the_till_receives_every_barcode_of_an_item(self):
		result, _ = self.run_get_pos_items(include_barcodes=True)
		soap, rice = result
		self.assertEqual(soap.barcodes, [{"barcode": "111", "uom": "Nos"}, {"barcode": "222", "uom": "Box"}])
		self.assertEqual(soap.barcode, "111")
		self.assertEqual(rice.barcodes, [])

	def test_a_normal_item_list_reads_no_barcodes(self):
		result, get_all = self.run_get_pos_items()
		get_all.assert_not_called()
		self.assertNotIn("barcodes", result[0])

	def test_the_page_carries_the_scale_label_layout(self):
		bootinfo = _dict()
		settings = MagicMock(prefix="2", item_code_starting_digit=2, item_code_total_digits=6)
		with (
			patch.object(boot.frappe, "session", _dict(user="cashier@example.com")),
			patch.object(boot.frappe, "get_all", return_value=[]),
			patch.object(boot.frappe, "get_single", return_value={}),
			patch.object(boot.frappe, "get_roles", return_value=[]),
			patch.object(boot, "get_item_search_settings", return_value={}),
			patch.object(boot, "get_number_format_settings", return_value={}),
			patch.object(boot, "get_current_user_permissions", return_value={}),
			patch.object(boot, "can_manage_role_permissions", return_value=False),
			patch.object(boot, "get_branding_payload", return_value={}),
			patch.object(boot, "get_scale_barcode_settings", return_value=settings),
		):
			boot.extend_bootinfo(bootinfo)
		self.assertEqual(bootinfo.xpos_scale_barcode["prefix"], "2")
		self.assertEqual(bootinfo.xpos_scale_barcode["item_code_starting_digit"], 2)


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
			patch.object(purchase_orders, "_resolve_supplier", return_value="SUP-1"),
			patch.object(purchase_orders, "get_price_list", return_value="Standard Buying"),
			patch.object(purchase_orders, "resolve_purchase_uom", return_value=("Kg", "Kg", 1)),
			patch.object(purchase_orders, "_build_purchase_taxes", return_value=[]),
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
