# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""Barcode and QR code generation utilities for X POS.

Provides functions to generate barcode and QR code images as base64-encoded
data URIs for use in print formats, Jinja templates, and the frontend.
"""

import base64
import html
import io
import json
import re
from typing import Literal

import frappe
from frappe import _

BARCODE_TYPES = {
	"code128": "code128",
	"code39": "code39",
	"ean13": "ean13",
	"ean8": "ean8",
	"upca": "upca",
	"isbn13": "isbn13",
	"isbn10": "isbn10",
	"issn": "issn",
	"pzn": "pzn",
	"jan": "jan",
	"itf": "itf",
	"gs1_128": "gs1_128",
}

BARCODE_TYPE_ALIASES = {
	"ean": "ean13",
	"ean-13": "ean13",
	"ean-8": "ean8",
	"upc": "upca",
	"upc-a": "upca",
	"code-39": "code39",
	"code-128": "code128",
	"gs1": "gs1_128",
	"gs1-128": "gs1_128",
	"gtin": "ean13",
	"gtin-14": "itf",
	"isbn": "isbn13",
	"isbn-10": "isbn10",
	"isbn-13": "isbn13",
}


def normalize_barcode_type(barcode_type: str | None, default: str = "code128") -> str:
	"""
	Resolve any barcode type label to a supported python-barcode class name.

	Accepts both the frontend identifiers (``code128``, ``ean13``) and the
	ERPNext Item Barcode labels (``CODE-39``, ``UPC-A``, ``EAN-13`` …).
	"""
	if not barcode_type:
		return default

	key = str(barcode_type).strip().lower()
	if key in BARCODE_TYPES:
		return key
	if key in BARCODE_TYPE_ALIASES:
		return BARCODE_TYPE_ALIASES[key]

	compact = key.replace(" ", "").replace("-", "").replace("_", "")
	for name in BARCODE_TYPES:
		if name.replace("_", "") == compact:
			return name
	for alias, name in BARCODE_TYPE_ALIASES.items():
		if alias.replace("-", "").replace("_", "") == compact:
			return name

	return default


def get_barcode_class(barcode_type: str):
	"""Return the python-barcode class for the given type identifier."""
	import barcode as python_barcode

	return python_barcode.get_barcode_class(BARCODE_TYPES[normalize_barcode_type(barcode_type)])


def generate_barcode(
	value: str,
	barcode_type: str = "code128",
	width: float = 0.4,
	height: float = 15.0,
	font_size: int = 10,
	text: str | None = None,
	show_text: bool = True,
	fmt: Literal["png", "svg"] = "svg",
) -> str:
	"""Generate a barcode image and return it as a base64 data URI.

	Args:
	    value: The data to encode in the barcode.
	    barcode_type: Type of barcode (code128, code39, ean13, etc.).
	    width: Module width in mm (default 0.4).
	    height: Barcode height in mm (default 15).
	    font_size: Size of the human-readable text below the barcode.
	    text: Custom text below the barcode (defaults to value).
	    show_text: Whether to display text below the barcode.
	    fmt: Output format, 'png' or 'svg' (default 'svg').

	Returns:
	    A base64-encoded data URI string (e.g. ``data:image/png;base64,...``).
	"""
	if not value:
		return ""

	try:
		barcode_cls = get_barcode_class(barcode_type)

		options = {
			"module_width": width,
			"module_height": height,
			"font_size": font_size,
			"text_distance": 5,
			"write_text": show_text,
		}

		buffer = io.BytesIO()

		if fmt == "svg":
			from barcode.writer import SVGWriter

			barcode_obj = barcode_cls(str(value), writer=SVGWriter())
			barcode_obj.write(buffer, options=options)
			encoded = base64.b64encode(buffer.getvalue()).decode("utf-8")
			return f"data:image/svg+xml;base64,{encoded}"
		else:
			from barcode.writer import ImageWriter

			options["dpi"] = 300
			barcode_obj = barcode_cls(str(value), writer=ImageWriter())
			barcode_obj.write(buffer, options=options)
			encoded = base64.b64encode(buffer.getvalue()).decode("utf-8")
			return f"data:image/png;base64,{encoded}"

	except Exception as e:
		if normalize_barcode_type(barcode_type) != "code128":
			return generate_barcode(value, "code128", width, height, font_size, text, show_text, fmt)
		frappe.log_error(f"Barcode generation failed for '{value}': {e}", "X POS Barcode")
		return ""


GUARDED_TYPES = {"ean13": 13, "jan": 13, "ean8": 8}


def encode_modules(value: str, barcode_type: str) -> tuple[str, str, str]:
	"""Encode ``value`` into a module string ('1' bar, 'G' guard bar, '0' space)."""
	barcode_type = normalize_barcode_type(barcode_type)
	barcode_cls = get_barcode_class(barcode_type)
	try:
		if barcode_type in GUARDED_TYPES:
			code = barcode_cls(value, guardbar=True)
			digits = re.sub(r"\D", "", code.get_fullcode())
			if len(value) == GUARDED_TYPES[barcode_type] and digits != value:
				raise ValueError(f"Invalid check digit for {barcode_type}: {value}")
			return barcode_type, "".join(code.build()), digits
		return barcode_type, "".join(barcode_cls(value).build()), value
	except Exception:
		if barcode_type == "code128":
			raise
		return encode_modules(value, "code128")


def generate_fitted_barcode(
	value: str,
	barcode_type: str = "code128",
	max_width: float = 27.0,
	height: float = 8.0,
	bar_width: float = 0.0,
	dpi: int = 203,
	text_size: float = 7.0,
) -> dict:
	"""Generate a barcode SVG at its exact printed size, for thermal labels."""
	empty = {"uri": "", "width": 0, "height": 0, "barcode_type": barcode_type}
	if not value:
		return empty

	try:
		value = str(value).strip()
		barcode_type, modules, text = encode_modules(value, barcode_type)
		guarded = barcode_type in GUARDED_TYPES
		font = max(float(text_size or 0), 0) * 25.4 / 72
		lead = 7 if guarded and font and len(text) == 13 else 0
		total_modules = lead + len(modules)

		dot = 25.4 / (dpi or 203)
		if bar_width and bar_width > 0:
			dots = max(round(bar_width / dot), 1)
		else:
			dots = max(int(max_width / total_modules / dot), 1)
		module = dots * dot
		width = module * total_modules
		text_height = font * 0.85 + 0.3 if font else 0
		total_height = height + text_height

		parts = []
		for m in re.finditer(r"G+|1+", modules):
			bar_height = height + (text_height * 0.55 if m.group()[0] == "G" else 0)
			parts.append(
				f'<rect x="{(lead + m.start()) * module:.4f}" width="{(m.end() - m.start()) * module:.4f}" '
				f'height="{bar_height:.4f}"/>'
			)

		if font:
			baseline = total_height - 0.1

			def text_el(chars: str, start: float, span: float, anchor: str = "start") -> str:
				fit = ""
				too_wide = len(chars) * font * 0.6 > span
				if anchor == "start" or too_wide:
					adjust = "spacingAndGlyphs" if too_wide else "spacing"
					fit = f' textLength="{span:.4f}" lengthAdjust="{adjust}"'
					anchor, x = "start", start
				else:
					x = start + span / 2
				return (
					f'<text x="{x:.4f}" y="{baseline:.4f}" text-anchor="{anchor}"{fit}>'
					f"{html.escape(chars)}</text>"
				)

			if guarded and len(text) == 13:
				parts.append(text_el(text[0], 0, lead * module * 0.8, "middle"))
				parts.append(text_el(text[1:7], (lead + 4) * module, 41 * module))
				parts.append(text_el(text[7:], (lead + 50) * module, 41 * module))
			elif guarded and len(text) == 8:
				parts.append(text_el(text[:4], 4 * module, 27 * module))
				parts.append(text_el(text[4:], 36 * module, 27 * module))
			else:
				parts.append(text_el(text, 0, width, "middle"))

		svg = (
			f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.3f}mm" height="{total_height:.3f}mm" '
			f'viewBox="0 0 {width:.4f} {total_height:.4f}" shape-rendering="crispEdges">'
			f'<rect width="100%" height="100%" fill="#fff"/>'
			f'<g fill="#000" font-family="Consolas, \'Courier New\', monospace" font-weight="bold" '
			f'font-size="{font:.4f}">{"".join(parts)}</g></svg>'
		)
		encoded = base64.b64encode(svg.encode("utf-8")).decode("utf-8")
		return {
			"uri": f"data:image/svg+xml;base64,{encoded}",
			"width": round(width, 3),
			"height": round(total_height, 3),
			"barcode_type": barcode_type,
		}

	except Exception as e:
		frappe.log_error(f"Barcode generation failed for '{value}': {e}", "X POS Barcode")
		return empty


def generate_qrcode(
	value: str,
	size: int = 4,
	border: int = 2,
	error_correction: str = "M",
	fmt: Literal["png", "svg"] = "png",
	fill_color: str = "black",
	back_color: str = "white",
) -> str:
	"""Generate a QR code image and return it as a base64 data URI.

	Args:
	    value: The data to encode in the QR code.
	    size: Box size in pixels (default 4).
	    border: Border width in boxes (default 2).
	    error_correction: Error correction level (L, M, Q, H).
	    fmt: Output format, 'png' (default) or 'svg'.
	    fill_color: QR module color (default 'black').
	    back_color: Background color (default 'white').

	Returns:
	    A base64-encoded data URI string.
	"""
	if not value:
		return ""

	try:
		import qrcode
		from qrcode.constants import (
			ERROR_CORRECT_H,
			ERROR_CORRECT_L,
			ERROR_CORRECT_M,
			ERROR_CORRECT_Q,
		)

		ec_map = {
			"L": ERROR_CORRECT_L,
			"M": ERROR_CORRECT_M,
			"Q": ERROR_CORRECT_Q,
			"H": ERROR_CORRECT_H,
		}

		ec_level = ec_map.get(str(error_correction).upper(), ERROR_CORRECT_M)

		qr = qrcode.QRCode(
			version=None,
			error_correction=ec_level,
			box_size=size,
			border=border,
		)
		qr.add_data(str(value))
		qr.make(fit=True)

		if fmt == "svg":
			import qrcode.image.svg

			factory = qrcode.image.svg.SvgPathImage
			img = qr.make_image(image_factory=factory, fill_color=fill_color, back_color=back_color)
			buffer = io.BytesIO()
			img.save(buffer)
			encoded = base64.b64encode(buffer.getvalue()).decode("utf-8")
			return f"data:image/svg+xml;base64,{encoded}"
		else:
			img = qr.make_image(fill_color=fill_color, back_color=back_color)
			buffer = io.BytesIO()
			img.save(buffer, format="PNG")
			encoded = base64.b64encode(buffer.getvalue()).decode("utf-8")
			return f"data:image/png;base64,{encoded}"

	except Exception as e:
		frappe.log_error(f"QR code generation failed for '{value}': {e}", "X POS QR Code")
		return ""


def generate_item_barcode_label(
	item_code: str,
	barcode_value: str | None = None,
	barcode_type: str = "code128",
	include_qr: bool = False,
	width: float = 0.4,
	height: float = 20.0,
	pos_profile: str | None = None,
) -> dict:
	"""Generate barcode (and optionally QR code) data for an item.

	This is designed for batch label printing. If no explicit barcode_value
	is given, the first barcode attached to the item is used, falling back
	to the item_code itself.

	Returns a dict with keys:
	    - item_code, item_name, barcode_value
	    - barcode_uri  (data URI of the barcode image)
	    - qrcode_uri   (data URI of the QR code, if requested)
	    - price, currency, uom
	"""
	if not item_code:
		return {}

	item = frappe.get_cached_doc("Item", item_code)

	if not barcode_value:
		barcodes = item.get("barcodes") or []
		if barcodes:
			barcode_value = barcodes[0].barcode
			barcode_type = barcodes[0].barcode_type or barcode_type
		else:
			barcode_value = item_code

	barcode_type = normalize_barcode_type(barcode_type)

	from xpos.x_pos.api.label_designer import resolve_price

	price, currency = resolve_price(item_code, item.stock_uom, pos_profile=pos_profile)

	barcode_uri = generate_barcode(
		barcode_value,
		barcode_type=barcode_type,
		width=width,
		height=height,
	)

	qrcode_uri = ""
	if include_qr:
		qrcode_uri = generate_qrcode(barcode_value, size=4, border=1)

	return {
		"item_code": item_code,
		"item_name": item.item_name,
		"barcode_value": barcode_value,
		"barcode_type": barcode_type,
		"barcode_uri": barcode_uri,
		"qrcode_uri": qrcode_uri,
		"price": price,
		"currency": currency,
		"uom": item.stock_uom or "Nos",
	}


@frappe.whitelist()
def get_item_barcode_labels(
	items: str | list,
	barcode_type: str = "code128",
	include_qr: bool = False,
	width: float = 0.4,
	height: float = 15.0,
	pos_profile: str | None = None,
) -> list[dict]:
	"""API: Generate barcode labels for a list of items.

	Args:
	    items: JSON string or list of dicts, each with:
	        - item_code (required)
	        - barcode (optional override)
	        - qty (number of labels, default 1)
	    barcode_type: Default barcode type.
	    include_qr: Whether to include QR codes.

	Returns:
	    List of label dicts, one per label copy.
	"""
	if isinstance(items, str):
		items = json.loads(items)

	if not isinstance(items, list):
		frappe.throw(_("items must be a list"), frappe.ValidationError)

	include_qr = bool(int(include_qr or 0))
	labels = []

	for entry in items:
		if isinstance(entry, str):
			entry = {"item_code": entry}

		item_code = entry.get("item_code")
		if not item_code:
			continue

		qty = max(int(entry.get("qty", 1)), 1)
		barcode_override = entry.get("barcode") or None
		entry_type = entry.get("barcode_type") or barcode_type

		label = generate_item_barcode_label(
			item_code=item_code,
			barcode_value=barcode_override,
			barcode_type=entry_type,
			include_qr=include_qr,
			width=float(width),
			height=float(height),
			pos_profile=pos_profile,
		)

		if label:
			for x in range(qty):
				labels.append(label)

	return labels


@frappe.whitelist()
def search_items_for_barcode(query: str = "") -> dict:
	"""API: Search items by name, code, or barcode for the barcode printing UI.

	Returns up to 20 matching items, each with the full list of barcodes
	attached to the item (so the user can pick which one to print).
	"""
	query = (query or "").strip()
	if not query:
		return {"items": []}

	like_query = f"%{query}%"

	items = frappe.db.sql(
		"""
        SELECT DISTINCT i.item_code, i.item_name
        FROM `tabItem` i
        LEFT JOIN `tabItem Barcode` ib ON ib.parent = i.name
        WHERE i.disabled = 0
          AND i.has_variants = 0
          AND (
            i.item_code LIKE %(q)s
            OR i.item_name LIKE %(q)s
            OR ib.barcode LIKE %(q)s
          )
        ORDER BY
            CASE WHEN i.item_code = %(exact)s THEN 0 ELSE 1 END,
            i.item_name
        LIMIT 20
        """,
		{"q": like_query, "exact": query},
		as_dict=True,
	)

	result = []
	for item in items:
		barcodes = frappe.get_all(
			"Item Barcode",
			filters={"parent": item.item_code, "parenttype": "Item"},
			fields=["barcode", "barcode_type", "uom"],
			order_by="idx asc",
		)
		result.append(
			{
				"item_code": item.item_code,
				"item_name": item.item_name,
				"barcodes": barcodes,
			}
		)

	return {"items": result}
