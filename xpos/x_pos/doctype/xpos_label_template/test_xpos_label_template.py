# Copyright (c) 2026, Ali Raza and Contributors
# See license.txt

import json
import unittest

import frappe

DOCTYPE = "XPOS Label Template"


def make_template(name: str, **kwargs):
	doc = {
		"doctype": DOCTYPE,
		"template_name": name,
		"label_width": 32,
		"label_height": 25,
		"columns": 3,
		"column_gap": 2,
		"row_gap": 2,
		"output_mode": "HTML",
		"layout_json": json.dumps(
			[{"id": "n", "type": "text", "x": 1, "y": 1, "w": 30, "h": 4, "content": "{{item_name}}"}]
		),
	}
	doc.update(kwargs)
	return frappe.get_doc(doc).insert(ignore_permissions=True)


class TestXPOSLabelTemplate(unittest.TestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_only_one_default_template(self):
		first = make_template("_Test Label A", is_default=1)
		make_template("_Test Label B", is_default=1)
		self.assertEqual(frappe.db.get_value(DOCTYPE, first.name, "is_default"), 0)
		self.assertEqual(frappe.db.count(DOCTYPE, {"is_default": 1}), 1)

	def test_element_past_the_label_edge_is_rejected(self):
		layout = [{"type": "text", "x": 20, "y": 1, "w": 20, "h": 4, "content": "x"}]
		with self.assertRaises(frappe.ValidationError):
			make_template("_Test Label Edge", layout_json=json.dumps(layout))

	def test_unknown_element_type_is_rejected(self):
		with self.assertRaises(frappe.ValidationError):
			make_template("_Test Label Type", layout_json=json.dumps([{"type": "image", "w": 1, "h": 1}]))

	def test_cost_fields_cannot_be_printed(self):
		layout = [{"type": "text", "x": 1, "y": 1, "w": 20, "h": 4, "content": "{{valuation_rate}}"}]
		with self.assertRaises(frappe.ValidationError):
			make_template("_Test Label Cost", layout_json=json.dumps(layout))

	def test_layout_is_normalised_with_defaults(self):
		doc = make_template("_Test Label Norm")
		el = json.loads(doc.layout_json)[0]
		self.assertEqual(el["font"]["overflow"], "shrink")
		self.assertEqual(el["font"]["tspl_font"], "2")
		self.assertTrue(el["id"])

	def test_network_printer_needs_a_valid_host(self):
		with self.assertRaises(frappe.ValidationError):
			make_template("_Test Label Net", output_mode="TSPL", transport="Network", printer_ip="bad host!")
		doc = make_template(
			"_Test Label Net OK", output_mode="TSPL", transport="Network", printer_ip="192.168.1.50"
		)
		self.assertEqual(doc.printer_port, 9100)
