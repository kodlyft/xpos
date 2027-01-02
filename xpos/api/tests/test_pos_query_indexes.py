import frappe
from frappe.tests import IntegrationTestCase

from xpos.patches import add_pos_query_indexes
from xpos.patches.common import drop_index

XPOS_OWNED = (
	("Sales Invoice", "pos_opening_shift_docstatus"),
	("Item Price", "item_pricelist_selling_uom"),
	("Payment Entry", "reference_no_docstatus"),
	("Loyalty Point Entry", "invoice_type_invoice"),
	("Loyalty Point Entry", "redeem_against"),
	("Loyalty Point Entry", "customer_company_expiry"),
)


class TestPosQueryIndexes(IntegrationTestCase):
	def test_migration_creates_missing_indexes(self):
		for doctype, index_name in XPOS_OWNED:
			drop_index(doctype, index_name)

		add_pos_query_indexes.execute()

		for doctype, index_name in XPOS_OWNED:
			self.assertTrue(frappe.db.has_index(f"tab{doctype}", index_name), f"{index_name} on {doctype}")

	def test_running_again_keeps_indexes(self):
		add_pos_query_indexes.execute()
		add_pos_query_indexes.execute()

		for doctype, index_name in XPOS_OWNED:
			self.assertTrue(frappe.db.has_index(f"tab{doctype}", index_name), f"{index_name} on {doctype}")
