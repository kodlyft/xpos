import unittest

from frappe import _dict

from xpos.x_pos.api.purchase_orders import row_prices, shown_prices


class TestPurchaseRowPrices(unittest.TestCase):
	def test_row_without_discount_keeps_its_rate(self):
		self.assertEqual(row_prices({"rate": 100, "qty": 3}), {"rate": 100})

	def test_percent_discount_becomes_price_list_rate_and_percentage(self):
		prices = row_prices({"rate": 100, "qty": 4, "discount_percent": 10})
		self.assertAlmostEqual(prices["rate"], 90)
		self.assertEqual(prices["price_list_rate"], 100)
		self.assertAlmostEqual(prices["discount_percentage"], 10)
		self.assertAlmostEqual(prices["discount_amount"], 10)

	def test_amount_discount_is_spread_over_the_whole_row(self):
		prices = row_prices({"rate": 100, "qty": 4, "discount_amount": 60})
		self.assertAlmostEqual(prices["rate"], 85)
		self.assertAlmostEqual(prices["discount_percentage"], 15)

	def test_discount_never_exceeds_the_row(self):
		self.assertAlmostEqual(row_prices({"rate": 10, "qty": 2, "discount_amount": 50})["rate"], 0)

	def test_row_without_quantity_keeps_its_rate(self):
		self.assertEqual(row_prices({"rate": 10, "qty": 0, "discount_percent": 5}), {"rate": 10})

	def test_saved_percent_discount_opens_as_a_percentage(self):
		item = _dict(rate=90, price_list_rate=100, discount_percentage=10, qty=4)
		self.assertEqual(shown_prices(item), {"rate": 100, "discount_percent": 10, "discount_amount": 0})

	def test_saved_amount_discount_opens_as_the_row_amount(self):
		item = _dict(rate=85.5, price_list_rate=100, discount_percentage=14.5333, qty=3)
		self.assertEqual(shown_prices(item), {"rate": 100, "discount_percent": 0, "discount_amount": 43.5})

	def test_saved_row_without_discount_opens_at_its_rate(self):
		item = _dict(rate=90, price_list_rate=100, discount_percentage=0, qty=1)
		self.assertEqual(shown_prices(item), {"rate": 90, "discount_percent": 0, "discount_amount": 0})
