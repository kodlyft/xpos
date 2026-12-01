# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""Barcode label templates."""

import json
import unittest
from unittest.mock import MagicMock, patch

import frappe

from xpos.patches.v3.create_default_label_template import ELEMENTS
from xpos.x_pos.api import label_designer
from xpos.x_pos.api.label_layout import is_allowed_placeholder, template_dict
from xpos.x_pos.api.tspl import compile_tspl, layout_text, mm_to_dots


def seed_template(**overrides) -> dict:
	doc = {
		"template_name": "Seed",
		"label_width": 32,
		"label_height": 25,
		"columns": 3,
		"column_gap": 2,
		"row_gap": 2,
		"left_margin": 1,
		"offset_x": 0,
		"offset_y": 0,
		"output_mode": "TSPL",
		"dpi": "203",
		"tspl_direction": "1",
		"tspl_speed": 4,
		"tspl_density": 8,
		"layout_json": json.dumps(ELEMENTS),
	}
	doc.update(overrides)
	return template_dict(frappe._dict(doc))


def label(name="Bathroom Essentials $1", price="280", barcode="9999999900105", barcode_type="EAN"):
	return {
		"values": {"item_name": name, "price": price, "barcode": barcode},
		"barcode_type": barcode_type,
	}


class TestTsplCompiler(unittest.TestCase):
	def test_header_matches_the_roll(self):
		job = compile_tspl(seed_template(), [label()])[0]
		lines = job.split("\r\n")
		self.assertEqual(lines[0], "SIZE 101.00 mm,25.00 mm")
		self.assertEqual(lines[1], "GAP 2.00 mm,0 mm")
		self.assertIn("DIRECTION 1,0", lines)

	def test_three_columns_are_offset_by_label_pitch(self):
		job = compile_tspl(seed_template(), [label()] * 3)[0]
		texts = [ln for ln in job.split("\r\n") if ln.startswith("TEXT") and "Price" in ln]
		xs = [int(t.split(" ")[1].split(",")[0]) for t in texts]
		pitch = mm_to_dots(34, 203)
		self.assertEqual(len(xs), 3)
		self.assertAlmostEqual(xs[1] - xs[0], pitch, delta=1)
		self.assertAlmostEqual(xs[2] - xs[1], pitch, delta=1)
		self.assertEqual(xs[0], mm_to_dots(1, 203) + mm_to_dots(1.5, 203))

	def test_one_print_per_row_and_short_last_row(self):
		job = compile_tspl(seed_template(), [label()] * 7)[0]
		self.assertEqual(job.count("PRINT 1,1"), 3)
		self.assertEqual(job.count("BARCODE"), 7)

	def test_valid_ean13_prints_as_ean13_without_check_digit(self):
		job = compile_tspl(seed_template(), [label()])[0]
		barcode = next(ln for ln in job.split("\r\n") if ln.startswith("BARCODE"))
		self.assertIn('"EAN13"', barcode)
		self.assertTrue(barcode.endswith('"999999990010"'))

	def test_bad_check_digit_falls_back_to_code128(self):
		job = compile_tspl(seed_template(), [label(barcode="9999999900106")])[0]
		barcode = next(ln for ln in job.split("\r\n") if ln.startswith("BARCODE"))
		self.assertIn('"128"', barcode)
		self.assertTrue(barcode.endswith('"9999999900106"'))

	def test_quotes_are_escaped(self):
		job = compile_tspl(seed_template(), [label(name='12" Ruler')])[0]
		self.assertIn('12\\["] Ruler', job)

	def test_long_names_shrink_to_a_smaller_font_instead_of_ellipsis(self):
		tpl = seed_template()
		name_el = tpl["elements"][0]
		laid = layout_text("FASHION ANKCLE CHAIN WITH STONES", name_el, 203)
		self.assertEqual(laid["font"], "1")
		self.assertNotIn("...", laid["lines"][0]["text"])

	def test_300_dpi_uses_more_dots(self):
		job = compile_tspl(seed_template(dpi="300"), [label()])[0]
		self.assertIn("SIZE 101.00 mm", job)
		texts = [ln for ln in job.split("\r\n") if ln.startswith("TEXT")]
		self.assertEqual(int(texts[0].split(" ")[1].split(",")[0]), mm_to_dots(2.5, 300))

	def test_calibration_prints_a_box_per_column(self):
		job = compile_tspl(seed_template(), [], calibration=True)[0]
		self.assertEqual(job.count("BOX"), 3)
		self.assertEqual(job.count("PRINT 1,1"), 1)

	def test_offsets_shift_everything(self):
		base = compile_tspl(seed_template(), [label()])[0]
		moved = compile_tspl(seed_template(offset_x=1, offset_y=0.5), [label()])[0]
		bx, by = text_origin(base)
		mx, my = text_origin(moved)
		self.assertEqual(mx - bx, mm_to_dots(1, 203))
		self.assertEqual(my - by, mm_to_dots(0.5, 203))


def text_origin(job: str) -> tuple[int, int]:
	line = next(ln for ln in job.split("\r\n") if ln.startswith("TEXT"))
	x, y = (int(v) for v in line.split(" ")[1].split(",")[:2])
	return x, y


class TestLabelData(unittest.TestCase):
	item_code = "_Test Label Item"

	def setUp(self):
		if not frappe.db.exists("Item", self.item_code):
			frappe.get_doc(
				{
					"doctype": "Item",
					"item_code": self.item_code,
					"item_name": "Bathroom Essentials $1",
					"item_group": frappe.db.get_value("Item Group", {"is_group": 0}, "name"),
					"stock_uom": frappe.db.get_value("UOM", {}, "name"),
					"standard_rate": 99,
					"valuation_rate": 12,
				}
			).insert(ignore_permissions=True)

	def tearDown(self):
		frappe.db.rollback()

	def test_price_falls_back_to_standard_rate(self):
		frappe.db.delete("Item Price", {"item_code": self.item_code})
		price = label_designer.resolve_price(self.item_code, price_list="_Missing Price List")[0]
		self.assertEqual(price, 99)

	def test_price_from_any_selling_list_when_profile_list_has_none(self):
		frappe.db.delete("Item Price", {"item_code": self.item_code})
		selling = frappe.db.get_value("Price List", {"selling": 1, "enabled": 1}, "name")
		frappe.get_doc(
			{
				"doctype": "Item Price",
				"item_code": self.item_code,
				"price_list": selling,
				"price_list_rate": 280,
			}
		).insert(ignore_permissions=True)
		price = label_designer.resolve_price(self.item_code, price_list="_Missing Price List")[0]
		self.assertEqual(price, 280)

	def test_label_values_format_price_and_hide_cost(self):
		tpl = seed_template()
		tpl["price_decimals"] = 0
		values = label_designer.resolve_label_values(tpl, {"item_code": self.item_code})["values"]
		self.assertEqual(values["item_name"], "Bathroom Essentials $1")
		self.assertNotIn("valuation_rate", values)
		self.assertNotIn(".", values["price"])

	def test_get_label_fields_excludes_cost_fields(self):
		names = {f["fieldname"] for f in label_designer.get_label_fields()}
		self.assertIn("item_name", names)
		self.assertIn("price", names)
		self.assertNotIn("valuation_rate", names)
		self.assertNotIn("last_purchase_rate", names)

	def test_linked_record_placeholder_reads_the_linked_doc(self):
		group = frappe.db.get_value("Item", self.item_code, "item_group")
		tpl = seed_template()
		tpl["elements"][0]["content"] = "{{ item_group.item_group_name }} | {{item_group.name}}"
		values = label_designer.resolve_label_values(tpl, {"item_code": self.item_code})["values"]
		expected = frappe.db.get_value("Item Group", group, "item_group_name")
		self.assertEqual(values["item_group.item_group_name"], expected)
		self.assertEqual(values["item_group.name"], group)

	def test_link_fields_are_offered_and_checked(self):
		fields = {f["fieldname"]: f for f in label_designer.get_label_fields()}
		self.assertEqual(fields["item_group"]["link_doctype"], "Item Group")
		linked = {f["fieldname"] for f in label_designer.get_link_fields("item_group")}
		self.assertIn("item_group.item_group_name", linked)
		self.assertTrue(is_allowed_placeholder("item_group.item_group_name"))
		self.assertFalse(is_allowed_placeholder("item_group.no_such_field"))
		self.assertFalse(is_allowed_placeholder("item_name.anything"))
		self.assertRaises(frappe.ValidationError, label_designer.get_link_fields, "item_name")


class TestNetworkPrinter(unittest.TestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_sends_only_to_the_template_address(self):
		doc = frappe.get_doc(
			{
				"doctype": "XPOS Label Template",
				"template_name": "_Test Net Label",
				"label_width": 32,
				"label_height": 25,
				"columns": 3,
				"output_mode": "TSPL",
				"transport": "Network",
				"printer_ip": "10.0.0.25",
				"printer_port": 9100,
				"layout_json": json.dumps(ELEMENTS),
			}
		).insert(ignore_permissions=True)

		conn = MagicMock()
		with patch.object(label_designer.socket, "create_connection") as create:
			create.return_value.__enter__.return_value = conn
			label_designer.send_to_network_printer(doc.name, calibration=1)

		create.assert_called_once()
		self.assertEqual(create.call_args[0][0], ("10.0.0.25", 9100))
		self.assertTrue(conn.sendall.call_args[0][0].startswith(b"SIZE"))

	def test_unsaved_template_cannot_choose_an_address(self):
		with self.assertRaises(frappe.ValidationError):
			label_designer.send_to_network_printer(json.dumps({"printer_ip": "169.254.169.254"}))
