import unittest
from unittest.mock import MagicMock, patch

from frappe import _dict

from xpos.x_pos.api import purchase_orders


def single_value(doctype, field):
	return {
		("Buying Settings", "buying_price_list"): "Standard Buying",
		("Selling Settings", "selling_price_list"): "Standard Selling",
	}.get((doctype, field))


class TestGetPriceList(unittest.TestCase):
	def resolve(self, kind, profile, enabled_list=None):
		db = MagicMock()
		db.get_single_value.side_effect = single_value
		db.get_value.return_value = enabled_list
		with (
			patch("xpos.x_pos.api.purchase_orders.frappe.db", new=db),
			patch("xpos.x_pos.api.purchase_orders.get") as get,
		):
			result = purchase_orders.get_price_list(kind, profile)
		return result, get, db

	def test_profile_dict_is_read_directly(self):
		profile = _dict(name="Sample", doctype="POS Profile", selling_price_list="Retail")
		result, get, _db = self.resolve("selling", profile)
		self.assertEqual(result, "Retail")
		get.assert_not_called()

	def test_profile_dict_without_buying_list_uses_buying_settings(self):
		result, get, db = self.resolve("buying", _dict(name="Sample", doctype="POS Profile"))
		self.assertEqual(result, "Standard Buying")
		get.assert_not_called()
		db.get_value.assert_not_called()

	def test_profile_name_goes_through_cached_profile(self):
		result, get, _db = self.resolve("selling", "Sample")
		get.assert_called_once_with("selling_price_list", "Sample")
		self.assertEqual(result, get.return_value)

	def test_falls_back_to_enabled_price_list_without_company_filter(self):
		db = MagicMock()
		db.get_single_value.return_value = None
		db.get_value.return_value = "Any Buying"
		with patch("xpos.x_pos.api.purchase_orders.frappe.db", new=db):
			result = purchase_orders.get_price_list("buying", _dict(name="Sample"))
		self.assertEqual(result, "Any Buying")
		db.get_value.assert_called_once_with("Price List", {"buying": 1, "enabled": 1}, "name")
