import { describe, expect, it } from "vitest";
import { chunkRows, columnOrigin, mmToDots, rollWidth } from "@/services/labels/geometry";
import { buildPrintHtml, driverPaperSize, expandCopies, fill } from "@/services/labels/renderLabel";
import { layoutTsplText } from "@/services/labels/tsplLayout";
import { defaultFont, newTemplate, type LabelElement, type LabelRecord } from "@/services/labels/types";

function template() {
	const t = newTemplate("Retail");
	t.elements = [
		{
			id: "name",
			type: "text",
			x: 1.5,
			y: 1.2,
			w: 29,
			h: 3.4,
			rotation: 0,
			content: "{{item_name}}",
			font: defaultFont(),
		},
		{
			id: "price",
			type: "text",
			x: 1.5,
			y: 4.8,
			w: 29,
			h: 3.4,
			rotation: 0,
			content: "Price: {{price}}",
			font: defaultFont(),
		},
	];
	return t;
}

function record(qty = 1): LabelRecord {
	return {
		item_code: "A",
		qty,
		values: { item_name: "Bathroom Essentials $1", price: "280" },
		images: {},
	};
}

describe("label geometry", () => {
	it("computes the row width from margin, labels and gaps", () => {
		expect(rollWidth(template())).toBe(1 + 3 * 32 + 2 * 2);
	});

	it("places each column one label pitch apart, with calibration offsets", () => {
		const t = { ...template(), offset_x: 0.5, offset_y: -0.3 };
		expect(columnOrigin(t, 0)).toEqual({ x: 1.5, y: -0.3 });
		expect(columnOrigin(t, 2).x).toBeCloseTo(1 + 2 * 34 + 0.5);
	});

	it("splits copies into rows with a short last row", () => {
		const rows = chunkRows(expandCopies([record(7)]), 3);
		expect(rows.map((r) => r.length)).toEqual([3, 3, 1]);
	});

	it("matches the server's dot rounding", () => {
		expect(mmToDots(34, 203)).toBe(272);
		expect(mmToDots(2.5, 300)).toBe(30);
	});
});

describe("print HTML", () => {
	it("sets the page to exactly one row and positions labels absolutely in mm", () => {
		const html = buildPrintHtml(template(), expandCopies([record(4)]));
		expect(html).toContain("@page { size: 101mm 25mm; margin: 0; }");
		expect(html.match(/class="page"/g)).toHaveLength(2);
		expect(html).toContain("left:35mm;top:0mm");
		expect(html).toContain("Bathroom Essentials $1");
		expect(html).toContain("Price: 280");
		expect(html).not.toContain("justify-content");
	});

	it("sends a portrait page and turns the content when page rotation is set", () => {
		const t = { ...template(), html_page_rotation: 90 as const };
		expect(driverPaperSize(t)).toEqual({ width: 25, height: 101 });
		const html = buildPrintHtml(t, [record()]);
		expect(html).toContain("@page { size: 25mm 101mm; margin: 0; }");
		expect(html).toContain("rotate(90deg)");
	});

	it("prints a calibration box per column", () => {
		const html = buildPrintHtml(template(), [], { calibration: true });
		expect(html.match(/<svg/g)).toHaveLength(3);
		expect(html).toContain(">C3<");
	});

	it("escapes item text", () => {
		const r = record();
		r.values.item_name = "<b>Tea & Co</b>";
		const html = buildPrintHtml(template(), [r]);
		expect(html).toContain("&lt;b&gt;Tea &amp; Co&lt;/b&gt;");
	});

	it("fills placeholders and blanks unknown ones", () => {
		expect(fill("Price: {{price}} {{nope}}", { price: "280" })).toBe("Price: 280 ");
	});

	it("fills linked-record placeholders", () => {
		expect(
			fill("{{ item_group.item_group_name }} / {{brand.name}}", {
				"item_group.item_group_name": "Bath",
				"brand.name": "Acme",
			}),
		).toBe("Bath / Acme");
	});

	it("makes each page label + row gap tall on continuous media, one label tall with gap sensing", () => {
		const gaps = { ...template(), row_gap: 3 };
		expect(driverPaperSize(gaps).height).toBe(25);
		const cont = { ...gaps, html_media: "Continuous" as const };
		expect(driverPaperSize(cont)).toEqual({ width: 101, height: 28 });
		expect(buildPrintHtml(cont, [record()])).toContain("@page { size: 101mm 28mm; margin: 0; }");
	});
});

describe("TSPL text layout (mirrors tspl.py)", () => {
	const el: LabelElement = {
		id: "n",
		type: "text",
		x: 1.5,
		y: 1.2,
		w: 29,
		h: 3.4,
		rotation: 0,
		content: "",
		font: defaultFont(),
	};

	it("shrinks to a smaller built-in font before cutting", () => {
		const laid = layoutTsplText("Bathroom Essentials $1", el, 203);
		expect(laid.font).toBe("1");
		expect(laid.lines[0].text).toBe("Bathroom Essentials $1");
	});

	it("keeps the chosen font when the text fits", () => {
		const laid = layoutTsplText("Price: 280", el, 203);
		expect(laid.font).toBe("2");
		expect(laid.lines[0].u).toBe(0);
	});

	it("centres using whole character cells", () => {
		const laid = layoutTsplText("ABCD", { ...el, font: { ...defaultFont(), align: "center" } }, 203);
		expect(laid.lines[0].u).toBe(92);
	});

	it("wraps onto as many lines as fit", () => {
		const laid = layoutTsplText(
			"FASHION ANKLE CHAIN WITH STONES",
			{ ...el, h: 8, font: { ...defaultFont(), overflow: "wrap", max_lines: 3 } },
			203,
		);
		expect(laid.lines.length).toBe(2);
		expect(laid.lines[1].v).toBe(20);
	});
});
