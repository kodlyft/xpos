# Copyright (c) 2026, Ali Raza and Contributors
# See license.txt

from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime, today

from xpos.x_pos.doctype.pos_closing_shift.closing_processing import invoices
from xpos.x_pos.doctype.pos_closing_shift.pos_closing_shift import get_unmerged_shifts


def insert_raw(doctype, **values):
	doc = frappe.get_doc({"doctype": doctype, "name": frappe.generate_hash(length=12), **values})
	doc.db_insert()
	return doc.name


def make_pos_invoice(consolidated_invoice=None, docstatus=1):
	return insert_raw(
		"POS Invoice",
		docstatus=docstatus,
		posting_date=today(),
		customer="_Test Shift Customer",
		grand_total=100,
		consolidated_invoice=consolidated_invoice,
	)


def make_closing_shift(*rows, docstatus=1):
	name = insert_raw(
		"POS Closing Shift", docstatus=docstatus, posting_date=today(), period_start_date=now_datetime()
	)
	for pos_invoice, sales_invoice in rows:
		insert_raw(
			"Sales Invoice Reference",
			parent=name,
			parenttype="POS Closing Shift",
			parentfield="pos_transactions",
			pos_invoice=pos_invoice,
			sales_invoice=sales_invoice,
		)
	return frappe.get_doc("POS Closing Shift", name)


class TestPOSClosingShift(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_unmerged_rows_cover_unconsolidated_and_unlinked_invoices(self):
		waiting = make_pos_invoice()
		unlinked = make_pos_invoice("SI-A")
		merged = make_pos_invoice("SI-B")
		cancelled = make_pos_invoice(docstatus=2)
		shift = make_closing_shift((waiting, None), (unlinked, None), (merged, "SI-B"), (cancelled, None))

		self.assertEqual(shift.get_unconsolidated_count(), 2)
		self.assertEqual({row.pos_invoice for row in shift.get_unmerged_invoices()}, {waiting, unlinked})

	def test_unmerged_shifts_lists_only_affected_submitted_shifts(self):
		affected = make_closing_shift((make_pos_invoice(), None)).name
		merged = make_closing_shift((make_pos_invoice("SI-C"), "SI-C")).name
		draft = make_closing_shift((make_pos_invoice(), None), docstatus=0).name

		names = get_unmerged_shifts()
		self.assertIn(affected, names)
		self.assertNotIn(merged, names)
		self.assertNotIn(draft, names)

	def test_unmerged_shifts_requires_read_permission(self):
		make_closing_shift((make_pos_invoice(), None))
		frappe.set_user("Guest")
		self.assertRaises(frappe.PermissionError, get_unmerged_shifts)

	def test_retry_queues_even_when_invoice_type_is_sales_invoice(self):
		shift = make_closing_shift((make_pos_invoice(), None))
		with (
			patch.object(invoices, "get_invoice_type", return_value="Sales Invoice"),
			patch.object(invoices.frappe, "enqueue") as enqueue,
		):
			invoices.consolidate_closing_shift_invoices(shift)
			enqueue.assert_not_called()
			shift.retry_consolidation()
			enqueue.assert_called_once()

	def test_job_skips_a_shift_cancelled_before_it_ran(self):
		shift = make_closing_shift((make_pos_invoice(), None), docstatus=2)
		with patch.object(invoices, "create_dated_merge_logs") as merge:
			invoices.run_closing_shift_consolidation(shift.name)
			merge.assert_not_called()

	def test_job_merges_only_the_remaining_invoices(self):
		waiting = make_pos_invoice()
		shift = make_closing_shift((waiting, None), (make_pos_invoice("SI-D"), "SI-D"))
		with (
			patch.object(invoices, "create_dated_merge_logs") as merge,
			patch.object(frappe.db, "commit"),
		):
			invoices.run_closing_shift_consolidation(shift.name)
		self.assertEqual([row.pos_invoice for row in merge.call_args.args[0]], [waiting])
