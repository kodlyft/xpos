# Copyright (c) 2026, Ali Raza and Contributors
# See license.txt

import re
from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime, today


class TestPOSOpeningShift(FrappeTestCase):
	def test_cancel_updates_status(self):
		name = frappe.generate_hash(length=12)
		frappe.get_doc(
			{
				"doctype": "POS Opening Shift",
				"name": name,
				"docstatus": 1,
				"status": "Open",
				"posting_date": today(),
				"period_start_date": now_datetime(),
			}
		).db_insert()
		shift = frappe.get_doc("POS Opening Shift", name)
		shift.flags.ignore_links = True
		shift.cancel()
		self.assertEqual(frappe.db.get_value("POS Opening Shift", name, "status"), "Cancelled")

	def test_form_script_methods_exist(self):
		script = Path(__file__).with_name("pos_opening_shift.js").read_text()
		paths = re.findall(r'"(xpos\.[\w.]+)"', script)
		self.assertTrue(paths)
		for path in paths:
			frappe.is_whitelisted(frappe.get_attr(path))
