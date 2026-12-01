# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

import ipaddress
import json
import re

import frappe
from frappe import _
from frappe.model.document import Document

from xpos.x_pos.api.label_layout import check_placeholders, normalize_layout

HOSTNAME_RE = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9-]{0,62})(\.[A-Za-z0-9]([A-Za-z0-9-]{0,62}))*$")


class XPOSLabelTemplate(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		column_gap: DF.Float
		columns: DF.Int
		disabled: DF.Check
		dpi: DF.Literal["203", "300", "600"]
		html_media: DF.Literal["Labels with gaps", "Continuous"]
		html_page_rotation: DF.Literal["0", "90", "270"]
		is_default: DF.Check
		label_height: DF.Float
		label_width: DF.Float
		layout_json: DF.JSON | None
		left_margin: DF.Float
		offset_x: DF.Float
		offset_y: DF.Float
		output_mode: DF.Literal["HTML", "TSPL"]
		pos_profile: DF.Link | None
		price_decimals: DF.Int
		price_list: DF.Link | None
		printer_ip: DF.Data | None
		printer_port: DF.Int
		row_gap: DF.Float
		show_currency_symbol: DF.Check
		template_name: DF.Data
		transport: DF.Literal["Network", "WebUSB"]
		tspl_density: DF.Int
		tspl_direction: DF.Literal["0", "1"]
		tspl_speed: DF.Int
	# end: auto-generated types

	def validate(self):
		self.validate_stock()
		self.validate_layout()
		self.validate_printer()

	def on_update(self):
		self.clear_other_defaults()

	def validate_stock(self):
		if (self.label_width or 0) < 5 or (self.label_height or 0) < 5:
			frappe.throw(_("Label width and height must be at least 5 mm."))
		if not 1 <= (self.columns or 0) <= 6:
			frappe.throw(_("Labels across must be between 1 and 6."))
		for field in ("column_gap", "row_gap", "left_margin"):
			if (self.get(field) or 0) < 0:
				frappe.throw(_("{0} cannot be negative.").format(_(self.meta.get_label(field))))
		if not 0 <= (self.price_decimals or 0) <= 6:
			frappe.throw(_("Price decimals must be between 0 and 6."))

	def validate_layout(self):
		elements = normalize_layout(self.layout_json, self.label_width, self.label_height, strict=True)
		check_placeholders(elements)
		self.layout_json = json.dumps(elements, indent=1)

	def validate_printer(self):
		if self.output_mode != "TSPL":
			return
		if not 0 <= (self.tspl_density or 0) <= 15:
			frappe.throw(_("TSPL density must be between 0 and 15."))
		if self.transport == "Network":
			if not self.printer_ip:
				frappe.throw(_("Enter the printer IP address for a network printer."))
			self.printer_ip = self.printer_ip.strip()
			if not is_valid_printer_host(self.printer_ip):
				frappe.throw(_("{0} is not a valid IP address or host name.").format(self.printer_ip))
			if not 1 <= (self.printer_port or 0) <= 65535:
				frappe.throw(_("Printer port must be between 1 and 65535."))

	def clear_other_defaults(self):
		"""Only one global default and one default per POS Profile."""
		if self.is_default:
			frappe.db.set_value(
				"XPOS Label Template",
				{"is_default": 1, "name": ("!=", self.name)},
				"is_default",
				0,
			)
		if self.pos_profile:
			frappe.db.set_value(
				"XPOS Label Template",
				{"pos_profile": self.pos_profile, "name": ("!=", self.name)},
				"pos_profile",
				None,
			)


def is_valid_printer_host(host: str) -> bool:
	try:
		ipaddress.ip_address(host)
		return True
	except ValueError:
		return bool(HOSTNAME_RE.match(host)) and len(host) <= 253
