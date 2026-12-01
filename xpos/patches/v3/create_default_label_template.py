# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

import json

import frappe

TEMPLATE_NAME = "Retail 3-up EAN-13"

ELEMENTS = [
	{
		"id": "name",
		"type": "text",
		"x": 1.5,
		"y": 1.2,
		"w": 29,
		"h": 3.4,
		"content": "{{item_name}}",
		"font": {
			"family": "mono",
			"size_pt": 8.5,
			"bold": True,
			"align": "left",
			"overflow": "shrink",
			"max_lines": 1,
			"tspl_font": "2",
			"tspl_mul": 1,
		},
	},
	{
		"id": "price",
		"type": "text",
		"x": 1.5,
		"y": 4.8,
		"w": 29,
		"h": 3.4,
		"content": "Price: {{price}}",
		"font": {
			"family": "mono",
			"size_pt": 8.5,
			"bold": True,
			"align": "left",
			"overflow": "shrink",
			"max_lines": 1,
			"tspl_font": "2",
			"tspl_mul": 1,
		},
	},
	{
		"id": "barcode",
		"type": "barcode",
		"x": 1.5,
		"y": 8.8,
		"w": 29,
		"h": 14.7,
		"barcode": {
			"symbology": "auto",
			"source": "{{barcode}}",
			"show_text": True,
			"text_size_pt": 8,
			"narrow_dots": 0,
			"align": "left",
		},
	},
]


def execute():
	frappe.reload_doc("x_pos", "doctype", "xpos_label_template")
	if frappe.db.count("XPOS Label Template"):
		return

	frappe.get_doc(
		{
			"doctype": "XPOS Label Template",
			"template_name": TEMPLATE_NAME,
			"is_default": 1,
			"label_width": 32,
			"label_height": 25,
			"columns": 3,
			"column_gap": 2,
			"row_gap": 2,
			"left_margin": 1,
			"output_mode": "HTML",
			"dpi": "203",
			"transport": "WebUSB",
			"printer_port": 9100,
			"tspl_direction": "1",
			"tspl_speed": 4,
			"tspl_density": 8,
			"price_decimals": 0,
			"layout_json": json.dumps(ELEMENTS),
		}
	).insert(ignore_permissions=True)
