/** Label renderer shared by the designer canvas and the HTML print path. */
import { chunkRows, columnOrigin, dotsToMm, rollWidth } from "./geometry";
import { axes, layoutTsplText } from "./tsplLayout";
import type { LabelElement, LabelRecord, LabelTemplate } from "./types";

const PT_TO_MM = 25.4 / 72;
const LINE_HEIGHT = 1.15;
const ASCENT = 0.8;
const FAMILIES = {
	mono: "Consolas, 'Courier New', monospace",
	sans: "Arial, Helvetica, sans-serif",
};

/** `{{field}}`, or `{{link_field.field}}` for a value on the record an Item Link field points to */
const PLACEHOLDER_RE = /\{\{\s*([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)?)\s*\}\}/g;

export function fill(text: string | undefined, values: Record<string, unknown> | null): string {
	if (!values) return text ?? "";
	return (text ?? "").replace(PLACEHOLDER_RE, (_m, key: string) => {
		const v = values[key];
		return v === null || v === undefined ? "" : String(v);
	});
}

export function escapeXml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

const n = (v: number) => Number(v.toFixed(4));

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** Width in mm of `text` at `sizeMm`. */
export function measureText(text: string, family: "mono" | "sans", bold: boolean, sizeMm: number): number {
	if (measureCtx === undefined) {
		try {
			measureCtx = document.createElement("canvas").getContext("2d");
		} catch {
			measureCtx = null;
		}
	}
	if (!measureCtx) return text.length * sizeMm * (family === "mono" ? 0.6 : 0.55);
	measureCtx.font = `${bold ? "bold " : ""}100px ${FAMILIES[family]}`;
	return (measureCtx.measureText(text).width / 100) * sizeMm;
}

interface FittedText {
	sizeMm: number;
	lines: string[];
}

export function fitHtmlText(text: string, el: LabelElement): FittedText {
	const font = el.font!;
	const { along, across } = axes(el);
	let sizeMm = font.size_pt * PT_TO_MM;
	const width = (t: string, s = sizeMm) => measureText(t, font.family, font.bold, s);
	const clip = (t: string, suffix = "") => {
		let s = t;
		while (s && width(s + suffix) > along) s = s.slice(0, -1);
		return s === t ? t : s + suffix;
	};

	if (font.overflow === "shrink") {
		const w = width(text);
		if (w > along) sizeMm = Math.max((sizeMm * along * 0.98) / w, 4 * PT_TO_MM);
		return { sizeMm, lines: [clip(text)] };
	}
	if (font.overflow === "wrap") {
		const maxLines = Math.max(Math.min(font.max_lines, Math.floor(across / (sizeMm * LINE_HEIGHT))), 1);
		const lines: string[] = [];
		let current = "";
		for (const word of text.split(/\s+/).filter(Boolean)) {
			const candidate = current ? `${current} ${word}` : word;
			if (width(candidate) <= along || !current) current = candidate;
			else {
				lines.push(current);
				current = word;
			}
		}
		if (current) lines.push(current);
		return { sizeMm, lines: lines.slice(0, maxLines).map((l) => clip(l)) };
	}
	if (font.overflow === "ellipsis") return { sizeMm, lines: [clip(text, "…")] };
	return { sizeMm, lines: [clip(text)] };
}

/** Transform placing an element's (along, across) system at its rotated start corner. */
export function elementTransform(el: LabelElement): string {
	switch (el.rotation) {
		case 90:
			return `translate(${n(el.x + el.w)} ${n(el.y)}) rotate(90)`;
		case 180:
			return `translate(${n(el.x + el.w)} ${n(el.y + el.h)}) rotate(180)`;
		case 270:
			return `translate(${n(el.x)} ${n(el.y + el.h)}) rotate(270)`;
		default:
			return `translate(${n(el.x)} ${n(el.y)})`;
	}
}

export interface RenderContext {
	template: Pick<LabelTemplate, "output_mode" | "dpi">;
	record: LabelRecord | null;
	/** Show {{placeholders}} and outlines when there is no item data (designer only) */
	showPlaceholders?: boolean;
}

function textAnchor(align: string): { anchor: string; x: (along: number) => number } {
	if (align === "center") return { anchor: "middle", x: (a) => a / 2 };
	if (align === "right") return { anchor: "end", x: (a) => a };
	return { anchor: "start", x: () => 0 };
}

function renderText(el: LabelElement, ctx: RenderContext): string {
	const font = el.font!;
	const text = fill(el.content, ctx.record?.values ?? null);
	if (!text.trim()) return "";
	const weight = font.bold ? "bold" : "normal";

	if (ctx.template.output_mode === "TSPL") {
		const dpi = ctx.template.dpi;
		const laid = layoutTsplText(text, el, dpi);
		const charW = dotsToMm(laid.charW, dpi);
		const lineH = dotsToMm(laid.lineH, dpi);
		return laid.lines
			.filter((l) => l.text)
			.map((l) => {
				const x = dotsToMm(l.u, dpi);
				const y = dotsToMm(l.v, dpi) + lineH * 0.82;
				return (
					`<text x="${n(x)}" y="${n(y)}" font-family="${FAMILIES.mono}" font-weight="bold" ` +
					`font-size="${n(lineH * 0.95)}" textLength="${n(l.text.length * charW)}" ` +
					`lengthAdjust="spacingAndGlyphs">${escapeXml(l.text)}</text>`
				);
			})
			.join("");
	}

	const { along } = axes(el);
	const fitted = fitHtmlText(text, el);
	const { anchor, x } = textAnchor(font.align);
	return fitted.lines
		.map((line, i) => {
			const y = fitted.sizeMm * ASCENT + i * fitted.sizeMm * LINE_HEIGHT;
			return (
				`<text x="${n(x(along))}" y="${n(y)}" text-anchor="${anchor}" font-family="${FAMILIES[font.family]}" ` +
				`font-weight="${weight}" font-size="${n(fitted.sizeMm)}">${escapeXml(line)}</text>`
			);
		})
		.join("");
}

function placeholderBox(el: LabelElement, label: string): string {
	const { along, across } = axes(el);
	return (
		`<rect width="${n(along)}" height="${n(across)}" fill="none" stroke="#9ca3af" stroke-width="0.2" stroke-dasharray="0.8 0.6"/>` +
		`<text x="${n(along / 2)}" y="${n(across / 2 + 1)}" text-anchor="middle" font-family="${FAMILIES.sans}" ` +
		`font-size="2.6" fill="#6b7280">${escapeXml(label)}</text>`
	);
}

function renderBarcode(el: LabelElement, ctx: RenderContext): string {
	const img = ctx.record?.images?.[el.id];
	if (!img?.uri) {
		return ctx.showPlaceholders ? placeholderBox(el, el.barcode?.source || "barcode") : "";
	}
	return (
		`<image href="${img.uri}" x="${n(img.offset ?? 0)}" y="0" width="${n(img.width ?? el.w)}" ` +
		`height="${n(img.height ?? el.h)}" preserveAspectRatio="none" style="image-rendering:pixelated"/>`
	);
}

function renderQr(el: LabelElement, ctx: RenderContext): string {
	const img = ctx.record?.images?.[el.id];
	if (!img?.uri) return ctx.showPlaceholders ? placeholderBox(el, "QR") : "";
	const side = Math.min(el.w, el.h);
	return `<image href="${img.uri}" x="0" y="0" width="${n(side)}" height="${n(side)}"/>`;
}

export function renderElement(el: LabelElement, ctx: RenderContext): string {
	switch (el.type) {
		case "text":
			return `<g transform="${elementTransform(el)}">${renderText(el, ctx)}</g>`;
		case "barcode":
			return `<g transform="${elementTransform(el)}">${renderBarcode(el, ctx)}</g>`;
		case "qr":
			return `<g transform="${elementTransform(el)}">${renderQr(el, ctx)}</g>`;
		case "line":
			return `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}" fill="#000"/>`;
		case "rect": {
			const s = el.stroke_mm ?? 0.3;
			return (
				`<rect x="${n(el.x + s / 2)}" y="${n(el.y + s / 2)}" width="${n(Math.max(el.w - s, 0))}" ` +
				`height="${n(Math.max(el.h - s, 0))}" fill="none" stroke="#000" stroke-width="${n(s)}"/>`
			);
		}
		default:
			return "";
	}
}

/** Inner SVG markup of one label (mm units, origin at the label's top-left). */
export function renderLabelInner(elements: LabelElement[], ctx: RenderContext): string {
	return elements.map((el) => renderElement(el, ctx)).join("");
}

export function renderLabelSvg(
	template: LabelTemplate,
	record: LabelRecord | null,
	attrs = "",
	showPlaceholders = false,
): string {
	const w = template.label_width;
	const h = template.label_height;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" ${attrs} viewBox="0 0 ${n(w)} ${n(h)}" ` +
		`width="${n(w)}mm" height="${n(h)}mm" shape-rendering="crispEdges" text-rendering="geometricPrecision">` +
		renderLabelInner(template.elements, { template, record, showPlaceholders }) +
		`</svg>`
	);
}

function calibrationSvg(template: LabelTemplate, col: number): string {
	const w = template.label_width;
	const h = template.label_height;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="${n(w)}mm" height="${n(h)}mm">` +
		`<rect x="0.5" y="0.5" width="${n(w - 1)}" height="${n(h - 1)}" fill="none" stroke="#000" stroke-width="0.25"/>` +
		`<line x1="${n(w / 2)}" y1="0.5" x2="${n(w / 2)}" y2="${n(h - 0.5)}" stroke="#000" stroke-width="0.15"/>` +
		`<line x1="0.5" y1="${n(h / 2)}" x2="${n(w - 0.5)}" y2="${n(h / 2)}" stroke="#000" stroke-width="0.15"/>` +
		`<text x="1.5" y="3.5" font-family="${FAMILIES.sans}" font-size="2.5" font-weight="bold">C${col + 1}</text>` +
		`</svg>`
	);
}

/** One entry per printed copy, in order. */
export function expandCopies(records: LabelRecord[]): LabelRecord[] {
	return records.flatMap((r) => Array.from({ length: Math.max(r.qty || 1, 1) }, () => r));
}

/** Height of one printed page. */
export function pageHeight(template: LabelTemplate): number {
	const h = template.label_height;
	return template.html_media === "Continuous" ? h + (template.row_gap || 0) : h;
}

/** The paper size the printer driver must be set to, as the browser will send it. */
export function driverPaperSize(template: LabelTemplate): { width: number; height: number } {
	const rw = Number(rollWidth(template).toFixed(2));
	const h = Number(pageHeight(template).toFixed(2));
	return template.html_page_rotation ? { width: h, height: rw } : { width: rw, height: h };
}

function pageTransform(template: LabelTemplate): string {
	const rw = rollWidth(template);
	const h = pageHeight(template);
	if (template.html_page_rotation === 90) return `transform: translate(${n(h)}mm, 0) rotate(90deg);`;
	if (template.html_page_rotation === 270) return `transform: translate(0, ${n(rw)}mm) rotate(-90deg);`;
	return "";
}

/** A complete print document. */
export function buildPrintHtml(
	template: LabelTemplate,
	labels: LabelRecord[],
	options: { calibration?: boolean } = {},
): string {
	const rw = rollWidth(template);
	const h = template.label_height;
	const paper = driverPaperSize(template);
	const cols = template.columns;
	const rows: (LabelRecord | null)[][] = options.calibration
		? [Array.from({ length: cols }, () => null)]
		: chunkRows(labels, cols);

	const body = rows
		.map((row) => {
			const cells = row
				.map((record, col) => {
					const o = columnOrigin(template, col);
					const style = `style="position:absolute;left:${n(o.x)}mm;top:${n(o.y)}mm"`;
					const svg = record ? renderLabelSvg(template, record) : calibrationSvg(template, col);
					return `<div class="label" ${style}>${svg}</div>`;
				})
				.join("");
			return `<div class="page"><div class="row">${cells}</div></div>`;
		})
		.join("");

	return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Barcode Labels</title>
<style>
@page { size: ${n(paper.width)}mm ${n(paper.height)}mm; margin: 0; }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${n(paper.width)}mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page {
	position: relative;
	width: ${n(paper.width)}mm;
	height: ${n(paper.height)}mm;
	overflow: hidden;
	break-after: page;
	page-break-after: always;
}
.page:last-child { break-after: auto; page-break-after: auto; }
.row {
	position: absolute;
	left: 0;
	top: 0;
	width: ${n(rw)}mm;
	height: ${n(h)}mm;
	transform-origin: 0 0;
	${pageTransform(template)}
}
.label { line-height: 0; }
.label svg { display: block; overflow: visible; }
</style>
</head>
<body>${body}</body>
</html>`;
}
