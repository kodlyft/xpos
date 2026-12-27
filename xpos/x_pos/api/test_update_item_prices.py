import unittest
from unittest.mock import MagicMock, patch

from xpos.x_pos.api import purchase_orders

UPSERT = "xpos.x_pos.api.purchase_orders._upsert_item_price"


def single_value(doctype, field):
	return {
		("Buying Settings", "buying_price_list"): "Standard Buying",
		("Selling Settings", "selling_price_list"): "Standard Selling",
	}.get((doctype, field))


class TestUpdateItemPrices(unittest.TestCase):
	def run_update(self, profile):
		items = [{"item_code": "ITEM-1", "rate": 80, "sale_price": 100, "conversion_factor": 1}]
		db = MagicMock()
		with patch("xpos.x_pos.api.purchase_orders.frappe.db", new=db), patch(UPSERT) as upsert:
			db.get_value.return_value = "Nos"
			db.get_single_value.side_effect = single_value
			purchase_orders.update_item_prices(items, profile)
		return {
			call.kwargs.get("buying") and "buying" or "selling": call.args[1]
			for call in upsert.call_args_list
		}

	def test_profile_without_buying_price_list_uses_buying_settings(self):
		profile = {
			"name": "Sample",
			"doctype": "POS Profile",
			"update_buying_price": 1,
			"update_selling_price": 1,
			"selling_price_list": "Retail",
		}
		self.assertEqual(self.run_update(profile), {"buying": "Standard Buying", "selling": "Retail"})

	def test_empty_selling_price_list_uses_selling_settings(self):
		profile = {"name": "Sample", "update_selling_price": 1, "selling_price_list": None}
		self.assertEqual(self.run_update(profile), {"selling": "Standard Selling"})

	def test_row_without_sale_price_keeps_the_selling_price(self):
		profile = {"name": "Sample", "update_selling_price": 1, "update_buying_price": 1}
		items = [{"item_code": "ITEM-1", "rate": 80, "sale_price": 0, "conversion_factor": 1}]
		db = MagicMock()
		with patch("xpos.x_pos.api.purchase_orders.frappe.db", new=db), patch(UPSERT) as upsert:
			db.get_value.return_value = "Nos"
			db.get_single_value.side_effect = single_value
			purchase_orders.update_item_prices(items, profile)
		self.assertEqual([call.args[1] for call in upsert.call_args_list], ["Standard Buying"])
