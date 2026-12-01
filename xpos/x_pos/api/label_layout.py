# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""Label template layout model shared by the DocType, the data API and the TSPL compiler."""

import json
import re
import uuid

import frappe
from frappe import _

ELEMENT_TYPES = ("text", "barcode", "qr", "line", "rect")
ROTATIONS = (0, 90, 180, 270)
FONT_FAMILIES = ("mono", "sans")
ALIGNMENTS = ("left", "center", "right")
OVERFLOW_MODES = ("shrink", "wrap", "clip", "ellipsis")
SYMBOLOGIES = ("auto", "code128", "ean13", "ean8", "upca", "code39", "itf")
TSPL_FONTS = ("1", "2", "3", "4", "5")
HTML_MEDIA = ("Labels with gaps", "Continuous")

PLACEHOLDER_RE = re.compile(r"\{\{\s*([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)?)\s*\}\}")

COMPUTED_FIELDS = {
	"item_code": "Item Code",
	"item_name": "Item Name",
	"barcode": "Barcode",
	"barcode_type": "Barcode Type",
	"price": "Price (formatted)",
	"price_raw": "Price (number)",
	"currency": "Currency",
	"currency_symbol": "Currency Symbol",
	"uom": "UOM",
	"print_date": "Print Date",
}

ALLOWED_ITEM_FIELDTYPES = {
	"Data",
	"Select",
	"Link",
	"Currency",
	"Float",
	"Int",
	"Small Text",
	"Date",
	"Check",
}

BLOCKED_ITEM_FIELDS = {
	"valuation_rate",
	"last_purchase_rate",
	"opening_stock",
	"safety_stock",
	"total_projected_qty",
	"over_delivery_receipt_allowance",
	"over_billing_allowance",
}

TOLERANCE_MM = 0.05


def label_safe(df) -> bool:
	"""A plain, stored, unrestricted value that may be printed on a label."""
	return (
		df.fieldtype in ALLOWED_ITEM_FIELDTYPES
		and df.fieldname not in BLOCKED_ITEM_FIELDS
		and not df.get("is_virtual")
		and not int(df.get("permlevel") or 0)
	)


def allowed_item_fields() -> dict[str, str]:
	"""Item fields (standard and custom) usable as ``{{placeholders}}``, by fieldname -> label."""
	fields = {}
	for df in frappe.get_meta("Item").fields:
		if not label_safe(df) or df.fieldname in COMPUTED_FIELDS:
			continue
		fields[df.fieldname] = _(df.label or df.fieldname)
	return fields


def item_link_fields() -> dict[str, str]:
	"""Label-safe Item Link fields, by fieldname -> linked DocType."""
	return {
		df.fieldname: df.options
		for df in frappe.get_meta("Item").fields
		if df.fieldtype == "Link" and df.options and label_safe(df) and df.fieldname not in COMPUTED_FIELDS
	}


def allowed_linked_fields(doctype: str) -> dict[str, str]:
	"""Fields of a linked DocType usable as ``{{link_field.fieldname}}``, by fieldname -> label."""
	fields = {"name": _("ID")}
	for df in frappe.get_meta(doctype).fields:
		if label_safe(df):
			fields[df.fieldname] = _(df.label or df.fieldname)
	return fields


def split_placeholder(name: str) -> tuple[str, str | None]:
	"""``item_group.item_group_name`` -> ("item_group", "item_group_name")."""
	link, _sep, field = name.partition(".")
	return link, (field or None)


def is_allowed_placeholder(name: str) -> bool:
	link, field = split_placeholder(name)
	if field is None:
		return link in COMPUTED_FIELDS or link in allowed_item_fields()
	target = item_link_fields().get(link)
	return bool(target) and field in allowed_linked_fields(target)


def placeholders_in(text: str | None) -> set[str]:
	return set(PLACEHOLDER_RE.findall(text or ""))


def fill(text: str | None, values: dict) -> str:
	"""Replace ``{{field}}`` with its value."""

	def repl(m: re.Match) -> str:
		value = values.get(m.group(1))
		return "" if value is None else str(value)

	return PLACEHOLDER_RE.sub(repl, text or "")


def element_sources(el: dict) -> list[str]:
	"""The strings of an element that may contain placeholders."""
	if el["type"] == "barcode":
		return [el["barcode"]["source"]]
	if el["type"] in ("text", "qr"):
		return [el.get("content") or ""]
	return []


def referenced_placeholders(elements: list[dict]) -> set[str]:
	names = set()
	for el in elements:
		for src in element_sources(el):
			names |= placeholders_in(src)
	return names


def num(value, default: float = 0.0) -> float:
	try:
		return float(value)
	except (TypeError, ValueError):
		return default


def choice(value, options: tuple, default):
	value = str(value) if isinstance(default, str) and value is not None else value
	return value if value in options else default


def parse_layout(raw) -> list:
	if raw in (None, ""):
		return []
	if isinstance(raw, str):
		try:
			raw = json.loads(raw)
		except ValueError:
			frappe.throw(_("Layout JSON is not valid JSON."))
	if isinstance(raw, dict):
		raw = raw.get("elements") or []
	if not isinstance(raw, list):
		frappe.throw(_("Layout JSON must be a list of elements."))
	return raw


def normalize_element(el: dict, label_w: float, label_h: float, strict: bool = True) -> dict:
	"""Fill defaults and check an element's type, size and position on the label."""
	if not isinstance(el, dict):
		frappe.throw(_("Each layout element must be an object."))

	el_type = el.get("type")
	if el_type not in ELEMENT_TYPES:
		frappe.throw(_("Unknown label element type: {0}").format(el_type))

	out = {
		"id": str(el.get("id") or uuid.uuid4().hex[:8]),
		"type": el_type,
		"x": round(num(el.get("x")), 3),
		"y": round(num(el.get("y")), 3),
		"w": round(num(el.get("w")), 3),
		"h": round(num(el.get("h")), 3),
		"rotation": int(num(el.get("rotation"))) if int(num(el.get("rotation"))) in ROTATIONS else 0,
	}

	if strict:
		if out["w"] <= 0 or out["h"] <= 0:
			frappe.throw(
				_("Element {0} ({1}) must have a width and height above 0.").format(out["id"], el_type)
			)
		if out["x"] < -TOLERANCE_MM or out["y"] < -TOLERANCE_MM:
			frappe.throw(_("Element {0} ({1}) starts outside the label.").format(out["id"], el_type))
		if out["x"] + out["w"] > label_w + TOLERANCE_MM or out["y"] + out["h"] > label_h + TOLERANCE_MM:
			frappe.throw(
				_("Element {0} ({1}) goes past the label edge ({2} x {3} mm).").format(
					out["id"], el_type, label_w, label_h
				)
			)

	if el_type in ("text", "qr"):
		out["content"] = str(el.get("content") or "")

	if el_type == "text":
		font = el.get("font") or {}
		out["font"] = {
			"family": choice(font.get("family"), FONT_FAMILIES, "mono"),
			"size_pt": max(num(font.get("size_pt"), 8), 1),
			"bold": bool(font.get("bold")),
			"align": choice(font.get("align"), ALIGNMENTS, "left"),
			"overflow": choice(font.get("overflow"), OVERFLOW_MODES, "shrink"),
			"max_lines": max(int(num(font.get("max_lines"), 1)), 1),
			"tspl_font": choice(font.get("tspl_font"), TSPL_FONTS, "2"),
			"tspl_mul": min(max(int(num(font.get("tspl_mul"), 1)), 1), 10),
		}

	if el_type == "barcode":
		bc = el.get("barcode") or {}
		out["barcode"] = {
			"symbology": choice(bc.get("symbology"), SYMBOLOGIES, "auto"),
			"source": str(bc.get("source") or "{{barcode}}"),
			"show_text": bool(bc.get("show_text", True)),
			"text_size_pt": max(num(bc.get("text_size_pt"), 7), 0),
			"narrow_dots": min(max(int(num(bc.get("narrow_dots"))), 0), 10),
			"align": choice(bc.get("align"), ALIGNMENTS, "center"),
		}

	if el_type == "rect":
		out["stroke_mm"] = max(num(el.get("stroke_mm"), 0.3), 0.1)

	return out


def normalize_layout(raw, label_w: float, label_h: float, strict: bool = True) -> list[dict]:
	elements = [normalize_element(el, label_w, label_h, strict) for el in parse_layout(raw)]
	seen = set()
	for el in elements:
		if el["id"] in seen:
			el["id"] = uuid.uuid4().hex[:8]
		seen.add(el["id"])
	return elements


def check_placeholders(elements: list[dict]) -> None:
	"""Reject placeholders that are not label-safe fields."""
	unknown = {p for p in referenced_placeholders(elements) if not is_allowed_placeholder(p)}
	if unknown:
		frappe.throw(
			_("These fields cannot be used on a label: {0}").format(", ".join(sorted(unknown))),
			title=_("Invalid Placeholder"),
		)


def template_dict(doc) -> dict:
	"""Plain, normalized dict of a template (a saved doc or an unsaved dict from the designer)."""
	get = doc.get
	label_w = max(num(get("label_width"), 32), 5)
	label_h = max(num(get("label_height"), 25), 5)
	return {
		"name": get("name") or get("template_name") or "",
		"template_name": get("template_name") or get("name") or "",
		"label_width": label_w,
		"label_height": label_h,
		"columns": min(max(int(num(get("columns"), 1)), 1), 6),
		"column_gap": max(num(get("column_gap"), 2), 0),
		"row_gap": max(num(get("row_gap"), 2), 0),
		"left_margin": max(num(get("left_margin")), 0),
		"offset_x": num(get("offset_x")),
		"offset_y": num(get("offset_y")),
		"output_mode": get("output_mode") if get("output_mode") in ("HTML", "TSPL") else "HTML",
		"dpi": int(num(get("dpi"), 203)) or 203,
		"html_page_rotation": choice(int(num(get("html_page_rotation"))), (0, 90, 270), 0),
		"html_media": choice(get("html_media"), HTML_MEDIA, HTML_MEDIA[0]),
		"transport": get("transport") or "WebUSB",
		"printer_ip": get("printer_ip") or "",
		"printer_port": int(num(get("printer_port"), 9100)) or 9100,
		"has_network_printer": bool(get("printer_ip")),
		"tspl_direction": int(num(get("tspl_direction"), 1)),
		"tspl_speed": int(num(get("tspl_speed"), 4)),
		"tspl_density": int(num(get("tspl_density"), 8)),
		"price_list": get("price_list") or "",
		"price_decimals": min(max(int(num(get("price_decimals"))), 0), 6),
		"show_currency_symbol": bool(int(num(get("show_currency_symbol")))),
		"is_default": bool(int(num(get("is_default")))),
		"pos_profile": get("pos_profile") or "",
		"elements": normalize_layout(
			get("layout_json") if get("layout_json") not in (None, "") else get("elements"),
			label_w,
			label_h,
			strict=False,
		),
	}


def roll_width(tpl: dict) -> float:
	"""Width of one printed row."""
	cols = tpl["columns"]
	return tpl["left_margin"] + cols * tpl["label_width"] + (cols - 1) * tpl["column_gap"]


def column_origin(tpl: dict, col: int) -> tuple[float, float]:
	"""Top-left of label ``col`` on the printed row, in mm, calibration offsets included."""
	x = tpl["left_margin"] + col * (tpl["label_width"] + tpl["column_gap"]) + tpl["offset_x"]
	return x, tpl["offset_y"]
