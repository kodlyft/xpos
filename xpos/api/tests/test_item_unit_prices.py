# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""A price set for another UOM, an expired price or a customer's own price never becomes the unit price."""

import frappe
from erpnext.tests.utils import ERPNextTestSuite

from xpos.api import items, price_check, sync
from xpos.api.tests.test_profile_settings_hardening import ensure, make_profile
from xpos.x_pos.api import purchase_orders
from xpos.x_pos.api.item_processing.barcode import get_items_from_barcode

ITEM = "_Test UP Item"
PRICE_LIST = "_Test UP Prices"
PROFILE = "_Test UP Profile"
CUSTOMER = "_Test Customer"


class TestItemUnitPrices(ERPNextTestSuite):
	def setUp(self):
		frappe.set_user("Administrator")
		ensure("Price List", PRICE_LIST, {"price_list_name": PRICE_LIST, "selling": 1, "currency": "INR"})
		if frappe.db.exists("Item", ITEM):
			frappe.delete_doc("Item", ITEM, force=True, ignore_permissions=True)
		frappe.get_doc(
			{
				"doctype": "Item",
				"item_code": ITEM,
				"item_name": ITEM,
				"item_group": "_Test Item Group",
				"stock_uom": "Nos",
				"is_stock_item": 0,
				"is_sales_item": 1,
				"uoms": [{"uom": "Nos", "conversion_factor": 1}, {"uom": "Box", "conversion_factor": 12}],
				"barcodes": [{"barcode": "UP590001"}, {"barcode": "UP590002", "uom": "Box"}],
			}
		).insert(ignore_permissions=True)
		frappe.db.delete("Item Price", {"item_code": ITEM})
		self.add_price(10000, uom="Nos")
		self.add_price(108000, uom="Box")
		make_profile(PROFILE, selling_price_list=PRICE_LIST)

	def add_price(self, rate, **fields):
		frappe.get_doc(
			{
				"doctype": "Item Price",
				"item_code": ITEM,
				"price_list": PRICE_LIST,
				"price_list_rate": rate,
				"selling": 1,
				**fields,
			}
		).insert(ignore_permissions=True)

	def test_a_box_price_added_after_the_unit_price_leaves_the_unit_price_alone(self):
		rows = items.get_pos_items(PROFILE, search_term=ITEM)
		rows = rows if isinstance(rows, list) else rows.get("items", [])
		self.assertEqual(next(r for r in rows if r["item_code"] == ITEM)["rate"], 10000)
		self.assertEqual(items.get_item_detail(ITEM, PROFILE)["rate"], 10000)
		self.assertEqual(items.get_price_for_uom(ITEM, "Nos", PROFILE)["rate"], 10000)
		self.assertEqual(price_check._get_rate(ITEM, PRICE_LIST), 10000)
		self.assertEqual(items.search_barcode("UP590001", PROFILE)["rate"], 10000)
		self.assertEqual(get_items_from_barcode(PRICE_LIST, "INR", "UP590001")["rate"], 10000)

	def test_a_box_sells_at_the_box_price(self):
		self.assertEqual(items.get_price_for_uom(ITEM, "Box", PROFILE)["rate"], 108000)
		self.assertEqual(price_check._get_rate(ITEM, PRICE_LIST, "Box"), 108000)
		self.assertEqual(items.search_barcode("UP590002", PROFILE)["rate"], 108000)
		self.assertEqual(get_items_from_barcode(PRICE_LIST, "INR", "UP590002")["rate"], 108000)

	def test_expired_and_customer_prices_are_not_the_unit_price(self):
		self.add_price(7, uom="Nos", valid_from="2000-01-01", valid_upto="2000-12-31")
		self.add_price(5, uom="Nos", customer=CUSTOMER)
		self.assertEqual(items.get_item_detail(ITEM, PROFILE)["rate"], 10000)
		self.assertEqual(items.get_item_detail(ITEM, PROFILE, customer=CUSTOMER)["rate"], 5)
		self.assertEqual(items.search_barcode("UP590001", PROFILE)["rate"], 10000)

	def test_the_offline_sync_leaves_out_customer_prices(self):
		self.add_price(5, uom="Nos", customer=CUSTOMER)
		synced = sync.get_item_prices(filters={"item_code": ITEM})
		self.assertEqual(sorted(row.price_list_rate for row in synced), [10000, 108000])

	def test_a_purchase_row_in_boxes_offers_twelve_unit_prices(self):
		self.assertEqual(purchase_orders.row_sale_price(ITEM, PRICE_LIST, 12), 120000)
		self.assertEqual(purchase_orders.row_sale_price(ITEM, PRICE_LIST), 10000)
