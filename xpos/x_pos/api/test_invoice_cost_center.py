import unittest
from types import SimpleNamespace
from unittest.mock import patch

from xpos.x_pos.api import invoice


class FakeDoc(SimpleNamespace):
	"""Namespace that also answers `doc.get(...)`, as Frappe documents do."""

	def get(self, key, default=None):
		return getattr(self, key, default)


def till_sale(**fields):
	values = {
		"is_pos": 1,
		"pos_profile": "Till 2",
		"is_consolidated": 0,
		"cost_center": "Main - TC",
		"items": [SimpleNamespace(cost_center="Main - TC"), SimpleNamespace(cost_center="Main - TC")],
		"taxes": [SimpleNamespace(cost_center="Main - TC"), SimpleNamespace(cost_center="Delivery - TC")],
	}
	values.update(fields)
	return FakeDoc(**values)


class TestTillCostCenter(unittest.TestCase):
	@patch("xpos.x_pos.api.invoice.frappe.get_cached_value", return_value="Till 2 - TC")
	def test_items_taxes_and_delivery_charge_are_booked_on_the_till(self, _profile):
		doc = till_sale()

		invoice.set_till_cost_center(doc)

		self.assertEqual(doc.cost_center, "Till 2 - TC")
		self.assertEqual({row.cost_center for row in doc.items}, {"Till 2 - TC"})
		self.assertEqual({row.cost_center for row in doc.taxes}, {"Till 2 - TC"})

	@patch("xpos.x_pos.api.invoice.frappe.get_cached_value", return_value="Till 2 - TC")
	def test_a_return_at_the_till_is_booked_on_the_till(self, _profile):
		doc = till_sale(is_return=1)

		invoice.set_till_cost_center(doc)

		self.assertEqual({row.cost_center for row in doc.items}, {"Till 2 - TC"})

	@patch("xpos.x_pos.api.invoice.frappe.get_cached_value", return_value=None)
	def test_a_profile_without_cost_center_keeps_the_company_default(self, _profile):
		doc = till_sale()

		invoice.set_till_cost_center(doc)

		self.assertEqual({row.cost_center for row in doc.items}, {"Main - TC"})
		self.assertEqual([row.cost_center for row in doc.taxes], ["Main - TC", "Delivery - TC"])

	@patch("xpos.x_pos.api.invoice.frappe.get_cached_value", return_value="Till 2 - TC")
	def test_a_consolidated_invoice_keeps_the_cost_centers_of_its_pos_invoices(self, profile):
		doc = till_sale(is_consolidated=1)

		invoice.set_till_cost_center(doc)

		self.assertEqual({row.cost_center for row in doc.items}, {"Main - TC"})
		profile.assert_not_called()

	@patch("xpos.x_pos.api.invoice.frappe.get_cached_value", return_value="Till 2 - TC")
	def test_a_desk_invoice_without_pos_is_left_alone(self, profile):
		doc = till_sale(is_pos=0)

		invoice.set_till_cost_center(doc)

		self.assertEqual(doc.cost_center, "Main - TC")
		profile.assert_not_called()
