# Copyright (c) 2026, Ali Raza and contributors
# For license information, please see license.txt

"""Compile a label template into TSPL for TSC / Xprinter / Gprinter style thermal printers."""

import re

from xpos.x_pos.api.barcode_generator import GUARDED_TYPES, encode_modules, normalize_barcode_type
from xpos.x_pos.api.label_layout import column_origin, fill, roll_width

FONT_CELLS = {
	203: {"1": (8, 12), "2": (12, 20), "3": (16, 24), "4": (24, 32), "5": (32, 48)},
	300: {"1": (12, 20), "2": (16, 28), "3": (24, 32), "4": (32, 48), "5": (48, 64)},
}

TSPL_SYMBOLOGY = {
	"code128": "128",
	"ean13": "EAN13",
	"jan": "EAN13",
	"ean8": "EAN8",
	"upca": "UPCA",
	"code39": "39",
	"itf": "25",
}

MODULE_UNITS = {"code39": (1, 3), "itf": (2, 5)}

TSPL_DATA_DIGITS = {"ean13": 12, "jan": 12, "ean8": 7, "upca": 11}

TEXT_ENCODING = "cp1252"


def mm_to_dots(mm: float, dpi: int) -> int:
	return round(mm * dpi / 25.4)


def font_cell(font: str, dpi: int) -> tuple[int, int]:
	table = FONT_CELLS[300] if dpi >= 300 else FONT_CELLS[203]
	w, h = table.get(str(font), table["2"])
	if dpi >= 600:
		return w * 2, h * 2
	return w, h


def axes(el: dict) -> tuple[float, float]:
	"""Length along the text/bars and across them, in mm, for the element's rotation."""
	if el["rotation"] in (90, 270):
		return el["h"], el["w"]
	return el["w"], el["h"]


def place(el: dict, u: int, v: int, dpi: int) -> tuple[int, int]:
	"""Map an offset (u along, v across) inside a rotated element to label dots."""
	x, y = mm_to_dots(el["x"], dpi), mm_to_dots(el["y"], dpi)
	w, h = mm_to_dots(el["w"], dpi), mm_to_dots(el["h"], dpi)
	rot = el["rotation"]
	if rot == 90:
		return x + w - v, y + u
	if rot == 180:
		return x + w - u, y + h - v
	if rot == 270:
		return x + v, y + h - u
	return x + u, y + v


def align_offset(avail: int, used: int, align: str) -> int:
	if align == "center":
		return max((avail - used) // 2, 0)
	if align == "right":
		return max(avail - used, 0)
	return 0


def wrap_words(text: str, cpl: int) -> list[str]:
	lines, current = [], ""
	for word in text.split():
		while len(word) > cpl:
			if current:
				lines.append(current)
				current = ""
			lines.append(word[:cpl])
			word = word[cpl:]
		candidate = f"{current} {word}" if current else word
		if len(candidate) <= cpl:
			current = candidate
		else:
			lines.append(current)
			current = word
	if current:
		lines.append(current)
	return lines or [""]


def layout_text(text: str, el: dict, dpi: int) -> dict:
	"""Fit text into the element with a built-in font."""
	font = el["font"]
	along_mm, across_mm = axes(el)
	avail = mm_to_dots(along_mm, dpi)
	avail_across = mm_to_dots(across_mm, dpi)
	name, mul = font["tspl_font"], font["tspl_mul"]
	overflow = font["overflow"]
	text = " ".join(str(text).split())

	if overflow == "shrink":
		candidates = [(name, m) for m in range(mul, 0, -1)]
		candidates += [(str(f), 1) for f in range(int(name) - 1, 0, -1)]
		for name, mul in candidates:
			cw = font_cell(name, dpi)[0]
			if len(text) * cw * mul <= avail:
				break

	cw, ch = font_cell(name, dpi)
	char_w, line_h = cw * mul, ch * mul
	cpl = max(avail // char_w, 0) if char_w else 0

	if overflow == "wrap":
		fit_lines = max(min(font["max_lines"], avail_across // line_h if line_h else 1), 1)
		lines = wrap_words(text, cpl) if cpl else [""]
		if len(lines) > fit_lines:
			lines = lines[:fit_lines]
		lines = [ln[:cpl] for ln in lines]
	elif overflow == "ellipsis" and len(text) > cpl:
		lines = [text[: max(cpl - 2, 0)] + ".." if cpl > 2 else text[:cpl]]
	else:
		lines = [text[:cpl]]

	return {
		"font": name,
		"mul": mul,
		"char_w": char_w,
		"line_h": line_h,
		"lines": [
			{"text": ln, "u": align_offset(avail, len(ln) * char_w, font["align"]), "v": i * line_h}
			for i, ln in enumerate(lines)
		],
	}


def guess_symbology(value: str) -> str:
	"""Pick a symbology from the value when the template says 'auto' and the item has none."""
	if value.isdigit():
		return {13: "ean13", 8: "ean8", 12: "upca"}.get(len(value), "code128")
	return "code128"


def barcode_plan(value: str, el: dict, dpi: int, item_barcode_type: str | None = None) -> dict:
	"""Symbology, bar width and size of a barcode element, shared by the TSPL and SVG output."""
	bc = el["barcode"]
	requested = bc["symbology"]
	if requested == "auto":
		requested = normalize_barcode_type(item_barcode_type, "") or guess_symbology(value)

	symbology, modules, text = encode_modules(value, requested)
	text_pt = bc["text_size_pt"] if bc["show_text"] else 0
	font_mm = text_pt * 25.4 / 72
	lead = 7 if symbology in GUARDED_TYPES and font_mm and len(text) == 13 else 0
	total = lead + len(modules)

	along_mm, across_mm = axes(el)
	dot = 25.4 / dpi
	narrow = bc["narrow_dots"] or max(int(along_mm / total / dot), 1)
	text_h = font_mm * 0.85 + 0.3 if font_mm else 0
	bar_h = max(across_mm - text_h, 2)
	width_dots = total * narrow

	return {
		"symbology": symbology,
		"value": value,
		"text": text,
		"narrow": narrow,
		"lead": lead,
		"modules": total,
		"width_dots": width_dots,
		"offset_dots": align_offset(mm_to_dots(along_mm, dpi), width_dots, bc["align"]),
		"bar_height_mm": round(bar_h, 3),
		"text_size_pt": text_pt,
	}


def escape(text: str) -> str:
	return str(text).replace('"', '\\["]')


def barcode_cmd(el: dict, plan: dict, dpi: int) -> str:
	symbology = plan["symbology"]
	narrow = plan["narrow"]
	units = MODULE_UNITS.get(symbology)
	if units:
		narrow_dots, wide_dots = narrow * units[0], narrow * units[1]
	else:
		narrow_dots = wide_dots = narrow
	data = plan["text"] if symbology in TSPL_DATA_DIGITS else plan["value"]
	if symbology in TSPL_DATA_DIGITS:
		data = re.sub(r"\D", "", data)[: TSPL_DATA_DIGITS[symbology]]
	x, y = place(el, plan["offset_dots"] + plan["lead"] * narrow, 0, dpi)
	human = 2 if plan["text_size_pt"] else 0
	height = mm_to_dots(plan["bar_height_mm"], dpi)
	return (
		f'BARCODE {x},{y},"{TSPL_SYMBOLOGY[symbology]}",{height},{human},{el["rotation"]},'
		f'{narrow_dots},{wide_dots},"{escape(data)}"'
	)


def qr_cmd(el: dict, value: str, dpi: int) -> str:
	import qrcode

	qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=0)
	qr.add_data(value)
	qr.make(fit=True)
	side = mm_to_dots(min(el["w"], el["h"]), dpi)
	cell = min(max(side // qr.modules_count, 1), 10)
	x, y = place(el, 0, 0, dpi)
	return f'QRCODE {x},{y},M,{cell},A,{el["rotation"]},"{escape(value)}"'


def element_commands(el: dict, label: dict, dpi: int, warnings: list) -> list[str]:
	values = label["values"]
	el_type = el["type"]

	if el_type == "text":
		text = fill(el["content"], values)
		if not text.strip():
			return []
		laid = layout_text(text, el, dpi)
		cmds = []
		for line in laid["lines"]:
			if not line["text"]:
				continue
			x, y = place(el, line["u"], line["v"], dpi)
			cmds.append(
				f'TEXT {x},{y},"{laid["font"]}",{el["rotation"]},{laid["mul"]},{laid["mul"]},"{escape(line["text"])}"'
			)
		return cmds

	if el_type == "barcode":
		value = fill(el["barcode"]["source"], values).strip()
		if not value:
			return []
		plan = barcode_plan(value, el, dpi, label.get("barcode_type"))
		if plan["symbology"] != el["barcode"]["symbology"] and el["barcode"]["symbology"] != "auto":
			warnings.append(f"{value}: printed as {plan['symbology'].upper()}")
		return [barcode_cmd(el, plan, dpi)]

	if el_type == "qr":
		value = fill(el["content"], values).strip()
		return [qr_cmd(el, value, dpi)] if value else []

	x, y = mm_to_dots(el["x"], dpi), mm_to_dots(el["y"], dpi)
	w, h = max(mm_to_dots(el["w"], dpi), 1), max(mm_to_dots(el["h"], dpi), 1)
	if el_type == "line":
		return [f"BAR {x},{y},{w},{h}"]
	if el_type == "rect":
		return [f"BOX {x},{y},{x + w},{y + h},{max(mm_to_dots(el['stroke_mm'], dpi), 1)}"]
	return []


def shift(cmd: str, dx: int, dy: int) -> str:
	"""Move a command's first x,y pair (and BOX's end point) by the column origin."""
	head, _, rest = cmd.partition(" ")
	parts = rest.split(",")
	parts[0] = str(max(int(parts[0]) + dx, 0))
	parts[1] = str(max(int(parts[1]) + dy, 0))
	if head == "BOX":
		parts[2] = str(max(int(parts[2]) + dx, 0))
		parts[3] = str(max(int(parts[3]) + dy, 0))
	return f"{head} {','.join(parts)}"


def calibration_commands(tpl: dict, dpi: int, col: int) -> list[str]:
	w, h = mm_to_dots(tpl["label_width"], dpi), mm_to_dots(tpl["label_height"], dpi)
	inset = mm_to_dots(0.5, dpi)
	return [
		f"BOX {inset},{inset},{w - inset},{h - inset},2",
		f"BAR {w // 2},{inset},1,{h - 2 * inset}",
		f"BAR {inset},{h // 2},{w - 2 * inset},1",
		f'TEXT {inset + 8},{inset + 8},"2",0,1,1,"C{col + 1}"',
	]


def header(tpl: dict) -> list[str]:
	return [
		f"SIZE {roll_width(tpl):.2f} mm,{tpl['label_height']:.2f} mm",
		f"GAP {tpl['row_gap']:.2f} mm,0 mm",
		f"DIRECTION {tpl['tspl_direction']},0",
		"REFERENCE 0,0",
		f"SPEED {tpl['tspl_speed']}",
		f"DENSITY {tpl['tspl_density']}",
		"CODEPAGE 1252",
		"SET TEAR ON",
	]


def compile_tspl(tpl: dict, labels: list[dict], calibration: bool = False) -> tuple[str, list[str]]:
	"""Build the TSPL job."""
	dpi = tpl["dpi"]
	cols = tpl["columns"]
	warnings: list[str] = []
	lines = header(tpl)

	if calibration:
		labels = [None] * cols

	for start in range(0, len(labels), cols):
		lines.append("CLS")
		for col, label in enumerate(labels[start : start + cols]):
			ox_mm, oy_mm = column_origin(tpl, col)
			dx, dy = mm_to_dots(ox_mm, dpi), mm_to_dots(oy_mm, dpi)
			if label is None:
				cmds = calibration_commands(tpl, dpi, col)
			else:
				cmds = []
				for el in tpl["elements"]:
					cmds += element_commands(el, label, dpi, warnings)
			lines += [shift(c, dx, dy) for c in cmds]
		lines.append("PRINT 1,1")

	job = "\r\n".join(lines) + "\r\n"
	try:
		job.encode(TEXT_ENCODING)
	except UnicodeEncodeError:
		warnings.append(
			"Some text has characters the printer's built-in fonts cannot print; they show as '?'. "
			"Use HTML output for Urdu/Arabic or other non-Latin names."
		)
	return job, sorted(set(warnings))


def encode_job(job: str) -> bytes:
	return job.encode(TEXT_ENCODING, errors="replace")
