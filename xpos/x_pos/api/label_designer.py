# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""API for the Label Designer and template-based barcode label printing."""

import base64
import json
import socket

import frappe
from frappe import _
from frappe.utils import flt, fmt_money, formatdate, getdate, nowdate

from xpos.x_pos.api.barcode_generator import (
	generate_fitted_barcode,
	generate_qrcode,
	normalize_barcode_type,
)
from xpos.x_pos.api.label_layout import (
	COMPUTED_FIELDS,
	allowed_item_fields,
	allowed_linked_fields,
	fill,
	item_link_fields,
	referenced_placeholders,
	split_placeholder,
	template_dict,
)
from xpos.x_pos.api.tspl import barcode_plan, compile_tspl, encode_job

DOCTYPE = "XPOS Label Template"
MAX_LABELS = 5000
NETWORK_TIMEOUT = 8


def price_from_list(item_code: str, price_list: str, uom: str | None, today) -> dict | None:
	rows = frappe.db.sql(
		"""
		SELECT ip.price_list_rate, ip.currency
		FROM `tabItem Price` ip
		WHERE ip.item_code = %(item)s
		  AND ip.price_list = %(pl)s
		  AND IFNULL(ip.customer, '') = ''
		  AND (ip.valid_from IS NULL OR ip.valid_from <= %(today)s)
		  AND (ip.valid_upto IS NULL OR ip.valid_upto >= %(today)s)
		ORDER BY
			CASE WHEN ip.uom = %(uom)s THEN 0 WHEN IFNULL(ip.uom, '') = '' THEN 1 ELSE 2 END,
			ip.valid_from DESC, ip.modified DESC
		LIMIT 1
		""",
		{"item": item_code, "pl": price_list, "uom": uom or "", "today": today},
		as_dict=True,
	)
	return rows[0] if rows else None


def any_selling_price(item_code: str, uom: str | None, today) -> dict | None:
	rows = frappe.db.sql(
		"""
		SELECT ip.price_list_rate, ip.currency
		FROM `tabItem Price` ip
		JOIN `tabPrice List` pl ON pl.name = ip.price_list
		WHERE ip.item_code = %(item)s
		  AND ip.selling = 1 AND pl.enabled = 1
		  AND IFNULL(ip.customer, '') = ''
		  AND (ip.valid_from IS NULL OR ip.valid_from <= %(today)s)
		  AND (ip.valid_upto IS NULL OR ip.valid_upto >= %(today)s)
		ORDER BY
			CASE WHEN ip.uom = %(uom)s THEN 0 WHEN IFNULL(ip.uom, '') = '' THEN 1 ELSE 2 END,
			ip.modified DESC
		LIMIT 1
		""",
		{"item": item_code, "uom": uom or "", "today": today},
		as_dict=True,
	)
	return rows[0] if rows else None


def price_lists_to_try(price_list: str | None = None, pos_profile: str | None = None) -> list[str]:
	lists = [price_list]
	if pos_profile and frappe.db.exists("POS Profile", pos_profile):
		lists.append(frappe.db.get_value("POS Profile", pos_profile, "selling_price_list"))
	lists.append(frappe.db.get_single_value("Selling Settings", "selling_price_list"))
	return list(dict.fromkeys(pl for pl in lists if pl))


def resolve_price(
	item_code: str,
	uom: str | None = None,
	price_list: str | None = None,
	pos_profile: str | None = None,
) -> tuple[float, str]:
	"""Selling price for a label."""
	today = getdate(nowdate())
	default_currency = frappe.defaults.get_global_default("currency") or "USD"

	for pl in price_lists_to_try(price_list, pos_profile):
		row = price_from_list(item_code, pl, uom, today)
		if row:
			return flt(row.price_list_rate), row.currency or default_currency

	row = any_selling_price(item_code, uom, today)
	if row:
		return flt(row.price_list_rate), row.currency or default_currency

	return flt(frappe.db.get_value("Item", item_code, "standard_rate")), default_currency


def format_price(price: float, currency: str, decimals: int, with_symbol: bool) -> str:
	return fmt_money(price, precision=decimals, currency=currency if with_symbol else None)


def load_template(template) -> dict:
	"""A template by name (permission-checked), or an unsaved dict from the designer preview."""
	if isinstance(template, str):
		template = template.strip()
		if template.startswith("{"):
			template = json.loads(template)
	if isinstance(template, dict):
		frappe.has_permission(DOCTYPE, "read", throw=True)
		return template_dict(frappe._dict(template))
	if not template:
		frappe.throw(_("Choose a label template."))
	doc = frappe.get_doc(DOCTYPE, template)
	doc.check_permission("read")
	return template_dict(doc)


@frappe.whitelist()
def get_label_fields() -> list[dict]:
	"""Placeholders the designer offers."""
	links = item_link_fields()
	fields = [{"fieldname": k, "label": _(v), "group": "Label"} for k, v in COMPUTED_FIELDS.items()]
	fields += [
		{"fieldname": k, "label": v, "group": "Item", "link_doctype": links.get(k)}
		for k, v in sorted(allowed_item_fields().items(), key=lambda kv: kv[1])
	]
	return fields


@frappe.whitelist()
def get_link_fields(link_field: str) -> list[dict]:
	"""Fields of the record an Item Link field points to."""
	target = item_link_fields().get(link_field)
	if not target:
		frappe.throw(_("{0} is not a link field on Item.").format(link_field))
	return [
		{"fieldname": f"{link_field}.{k}", "label": v, "group": target}
		for k, v in sorted(allowed_linked_fields(target).items(), key=lambda kv: kv[1])
	]


@frappe.whitelist()
def get_templates() -> list[dict]:
	"""Enabled templates with their full layout, for the printer and the designer."""
	names = frappe.get_list(
		DOCTYPE,
		filters={"disabled": 0},
		pluck="name",
		order_by="is_default desc, template_name asc",
	)
	return [template_dict(frappe.get_doc(DOCTYPE, name)) for name in names]


@frappe.whitelist()
def get_default_template(pos_profile: str | None = None) -> str | None:
	"""Name of the template for this POS Profile, else the global default."""
	if pos_profile:
		name = frappe.db.get_value(DOCTYPE, {"pos_profile": pos_profile, "disabled": 0}, "name")
		if name:
			return name
	return frappe.db.get_value(DOCTYPE, {"is_default": 1, "disabled": 0}, "name")


def parse_items(items) -> list[dict]:
	if isinstance(items, str):
		items = json.loads(items or "[]")
	if not isinstance(items, list):
		frappe.throw(_("items must be a list"))
	out = []
	for entry in items:
		if isinstance(entry, str):
			entry = {"item_code": entry}
		if not isinstance(entry, dict) or not entry.get("item_code"):
			continue
		out.append(
			{
				"item_code": entry["item_code"],
				"barcode": (entry.get("barcode") or "").strip() or None,
				"barcode_type": entry.get("barcode_type") or None,
				"qty": max(int(flt(entry.get("qty") or 1)), 1),
			}
		)
	if sum(e["qty"] for e in out) > MAX_LABELS:
		frappe.throw(_("You can print at most {0} labels at a time.").format(MAX_LABELS))
	return out


def item_barcode(item_code: str, barcode: str | None, barcode_type: str | None) -> tuple[str, str, str]:
	"""(barcode value, barcode type, uom)."""
	rows = frappe.get_all(
		"Item Barcode",
		filters={"parent": item_code, "parenttype": "Item"},
		fields=["barcode", "barcode_type", "uom"],
		order_by="idx asc",
	)
	if barcode:
		match = next((r for r in rows if r.barcode == barcode), None)
		if match:
			return match.barcode, barcode_type or match.barcode_type or "", match.uom or ""
		return barcode, barcode_type or "", ""
	if rows:
		return rows[0].barcode, rows[0].barcode_type or "", rows[0].uom or ""
	return item_code, "", ""


def linked_placeholders(wanted: set[str]) -> dict[str, list[str]]:
	"""Group linked placeholders by link field, e.g. item_group -> [item_group_name]."""
	links = item_link_fields()
	out: dict[str, set[str]] = {}
	for name in wanted:
		link, field = split_placeholder(name)
		if field and link in links and field in allowed_linked_fields(links[link]):
			out.setdefault(link, set()).add(field)
	return {k: sorted(v) for k, v in out.items()}


def linked_values(link_field: str, link_value, fields: list[str], cache: dict) -> dict:
	"""Values of the linked record, keyed ``link_field.field``."""
	key = (link_field, link_value)
	if key not in cache:
		target = item_link_fields()[link_field]
		row = {}
		if link_value and frappe.has_permission(target, "read"):
			db_fields = [f for f in fields if f != "name"]
			row = (
				(frappe.db.get_value(target, link_value, db_fields, as_dict=True) or {}) if db_fields else {}
			)
			row["name"] = link_value
		cache[key] = row
	row = cache[key]
	return {f"{link_field}.{f}": ("" if row.get(f) is None else row.get(f)) for f in fields}


def resolve_label_values(
	tpl: dict, entry: dict, pos_profile: str | None = None, cache: dict | None = None
) -> dict:
	"""Placeholder values for one item, for the fields the template uses."""
	cache = {} if cache is None else cache
	item_code = entry["item_code"]
	if not frappe.db.exists("Item", item_code):
		frappe.throw(_("Item {0} not found").format(item_code))
	frappe.has_permission("Item", "read", item_code, throw=True)

	wanted = referenced_placeholders(tpl["elements"])
	linked = linked_placeholders(wanted)
	item_fields = sorted(((wanted | set(linked)) & set(allowed_item_fields())) | {"item_name", "stock_uom"})
	item = frappe.db.get_value("Item", item_code, item_fields, as_dict=True) or {}

	barcode, barcode_type, barcode_uom = item_barcode(
		item_code, entry.get("barcode"), entry.get("barcode_type")
	)
	uom = barcode_uom or item.get("stock_uom") or ""
	price, currency = resolve_price(item_code, uom, tpl["price_list"], pos_profile)

	values = {k: ("" if v is None else v) for k, v in item.items()}
	for link_field, target_fields in linked.items():
		values.update(linked_values(link_field, item.get(link_field), target_fields, cache))
	values.update(
		{
			"item_code": item_code,
			"item_name": item.get("item_name") or item_code,
			"barcode": barcode,
			"barcode_type": barcode_type,
			"price": format_price(price, currency, tpl["price_decimals"], tpl["show_currency_symbol"]),
			"price_raw": price,
			"currency": currency,
			"currency_symbol": frappe.db.get_value("Currency", currency, "symbol") or currency,
			"uom": uom,
			"print_date": formatdate(nowdate()),
		}
	)
	return {"values": values, "barcode_type": barcode_type}


def element_images(tpl: dict, label: dict, warnings: list) -> dict:
	"""Pre-rendered barcode / QR SVGs per element id, sized for the template's printer dots."""
	images = {}
	dpi = tpl["dpi"]
	for el in tpl["elements"]:
		if el["type"] == "barcode":
			value = fill(el["barcode"]["source"], label["values"]).strip()
			if not value:
				continue
			plan = barcode_plan(value, el, dpi, label["barcode_type"])
			along = el["h"] if el["rotation"] in (90, 270) else el["w"]
			fitted = generate_fitted_barcode(
				value,
				barcode_type=plan["symbology"],
				max_width=along,
				height=plan["bar_height_mm"],
				bar_width=plan["narrow"] * 25.4 / dpi,
				dpi=dpi,
				text_size=plan["text_size_pt"],
			)
			requested = el["barcode"]["symbology"]
			if requested == "auto":
				requested = normalize_barcode_type(label["barcode_type"], "")
			if requested and plan["symbology"] != requested:
				warnings.append(
					_("{0} is not a valid {1}; printed as {2}.").format(
						value, requested.upper(), plan["symbology"].upper()
					)
				)
			images[el["id"]] = {
				"uri": fitted["uri"],
				"width": fitted["width"],
				"height": fitted["height"],
				"symbology": plan["symbology"],
				"offset": round(plan["offset_dots"] * 25.4 / dpi, 3),
			}
		elif el["type"] == "qr":
			value = fill(el["content"], label["values"]).strip()
			if value:
				images[el["id"]] = {"uri": generate_qrcode(value, border=0, fmt="svg")}
	return images


@frappe.whitelist()
def get_label_data(template: str | dict, items: str | list, pos_profile: str | None = None) -> dict:
	"""Resolved values and barcode images, one record per item (the browser repeats by qty)."""
	tpl = load_template(template)
	warnings: list[str] = []
	records = []
	cache: dict = {}
	for entry in parse_items(items):
		label = resolve_label_values(tpl, entry, pos_profile, cache)
		records.append(
			{
				"item_code": entry["item_code"],
				"qty": entry["qty"],
				"values": label["values"],
				"images": element_images(tpl, label, warnings),
			}
		)
	return {"template": tpl, "labels": records, "warnings": sorted(set(warnings))}


def expanded_labels(tpl: dict, items, pos_profile: str | None) -> list[dict]:
	labels = []
	cache: dict = {}
	for entry in parse_items(items):
		label = resolve_label_values(tpl, entry, pos_profile, cache)
		labels += [label] * entry["qty"]
	return labels


@frappe.whitelist()
def build_tspl(
	template: str | dict,
	items: str | list | None = None,
	pos_profile: str | None = None,
	calibration: int | bool = 0,
) -> dict:
	"""Compile the print job to TSPL."""
	tpl = load_template(template)
	calibration = bool(int(calibration or 0))
	labels = [] if calibration else expanded_labels(tpl, items or [], pos_profile)
	if not calibration and not labels:
		frappe.throw(_("Add at least one item to print."))
	job, warnings = compile_tspl(tpl, labels, calibration=calibration)
	return {
		"tspl": job,
		"data": base64.b64encode(encode_job(job)).decode("ascii"),
		"labels": len(labels),
		"warnings": warnings,
	}


@frappe.whitelist(methods=["POST"])
def send_to_network_printer(
	template: str,
	items: str | list | None = None,
	pos_profile: str | None = None,
	calibration: int | bool = 0,
) -> dict:
	"""Send the TSPL job from the server to the template's network printer (raw port, 9100)."""
	if not isinstance(template, str) or template.strip().startswith("{"):
		frappe.throw(_("Save the template before printing to a network printer."))
	doc = frappe.get_doc(DOCTYPE, template)
	doc.check_permission("read")
	if doc.output_mode != "TSPL" or doc.transport != "Network" or not doc.printer_ip:
		frappe.throw(_("Template {0} is not set up for a network printer.").format(doc.name))

	result = build_tspl(doc.name, items, pos_profile, calibration)
	payload = base64.b64decode(result["data"])
	try:
		with socket.create_connection(
			(doc.printer_ip, int(doc.printer_port or 9100)), NETWORK_TIMEOUT
		) as conn:
			conn.sendall(payload)
	except OSError as e:
		frappe.throw(
			_("Could not reach the label printer at {0}:{1} ({2}).").format(
				doc.printer_ip, doc.printer_port or 9100, str(e)
			),
			title=_("Printer Not Reachable"),
		)
	return {"labels": result["labels"], "warnings": result["warnings"]}
