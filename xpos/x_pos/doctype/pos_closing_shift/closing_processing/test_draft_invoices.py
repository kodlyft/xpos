import unittest
from unittest.mock import patch

from xpos.x_pos.doctype.pos_closing_shift.closing_processing import invoices

MODULE = "xpos.x_pos.doctype.pos_closing_shift.closing_processing.invoices"


class TestDraftInvoicesAreDeletedAtClosing(unittest.TestCase):
	@patch(f"{MODULE}.get_invoice_type", return_value="Sales Invoice")
	@patch(f"{MODULE}.frappe")
	def test_a_cashier_without_delete_right_still_closes(self, mock_frappe, _doctype):
		mock_frappe.db.get_value.return_value = 1
		mock_frappe.get_all.return_value = ["SINV-DRAFT-1"]

		invoices.delete_draft_invoices("POS-OPEN-1", "POS-PROFILE-1")

		mock_frappe.delete_doc.assert_called_once_with(
			"Sales Invoice", "SINV-DRAFT-1", force=True, ignore_permissions=True
		)

	@patch(f"{MODULE}.get_invoice_type", return_value="Sales Invoice")
	@patch(f"{MODULE}.frappe")
	def test_drafts_stay_when_the_profile_does_not_allow_deleting_them(self, mock_frappe, _doctype):
		mock_frappe.db.get_value.return_value = 0

		invoices.delete_draft_invoices("POS-OPEN-1", "POS-PROFILE-1")

		mock_frappe.delete_doc.assert_not_called()
