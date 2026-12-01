/** Text fitting with the built-in TSPL fonts; mirrors `tspl.layout_text`. */
import { mmToDots } from "./geometry";
import type { LabelElement, TsplFont } from "./types";

const FONT_CELLS: Record<203 | 300, Record<TsplFont, [number, number]>> = {
	203: { "1": [8, 12], "2": [12, 20], "3": [16, 24], "4": [24, 32], "5": [32, 48] },
	300: { "1": [12, 20], "2": [16, 28], "3": [24, 32], "4": [32, 48], "5": [48, 64] },
};

export function fontCell(font: string, dpi: number): [number, number] {
	const table = dpi >= 300 ? FONT_CELLS[300] : FONT_CELLS[203];
	const [w, h] = table[font as TsplFont] ?? table["2"];
	return dpi >= 600 ? [w * 2, h * 2] : [w, h];
}

export function axes(el: LabelElement): { along: number; across: number } {
	return el.rotation === 90 || el.rotation === 270
		? { along: el.h, across: el.w }
		: { along: el.w, across: el.h };
}

export function alignOffset(avail: number, used: number, align: string): number {
	if (align === "center") return Math.max(Math.floor((avail - used) / 2), 0);
	if (align === "right") return Math.max(avail - used, 0);
	return 0;
}

export function wrapText(text: string, cpl: number): string[] {
	const lines: string[] = [];
	let current = "";
	for (let word of text.split(/\s+/).filter(Boolean)) {
		while (word.length > cpl) {
			if (current) {
				lines.push(current);
				current = "";
			}
			lines.push(word.slice(0, cpl));
			word = word.slice(cpl);
		}
		const candidate = current ? `${current} ${word}` : word;
		if (candidate.length <= cpl) current = candidate;
		else {
			lines.push(current);
			current = word;
		}
	}
	if (current) lines.push(current);
	return lines.length ? lines : [""];
}

export interface TsplTextLayout {
	font: string;
	mul: number;
	charW: number;
	lineH: number;
	lines: { text: string; u: number; v: number }[];
}

/** Offsets `u` (along) and `v` (across) are in dots from the element's start corner. */
export function layoutTsplText(raw: string, el: LabelElement, dpi: number): TsplTextLayout {
	const font = el.font!;
	const { along, across } = axes(el);
	const avail = mmToDots(along, dpi);
	const availAcross = mmToDots(across, dpi);
	let name: string = font.tspl_font;
	let mul = font.tspl_mul;
	const text = raw.split(/\s+/).filter(Boolean).join(" ");

	if (font.overflow === "shrink") {
		const candidates: [string, number][] = [];
		for (let m = mul; m >= 1; m--) candidates.push([name, m]);
		for (let f = Number(name) - 1; f >= 1; f--) candidates.push([String(f), 1]);
		for (const [n, m] of candidates) {
			name = n;
			mul = m;
			if (text.length * fontCell(n, dpi)[0] * m <= avail) break;
		}
	}

	const [cw, ch] = fontCell(name, dpi);
	const charW = cw * mul;
	const lineH = ch * mul;
	const cpl = charW ? Math.max(Math.floor(avail / charW), 0) : 0;

	let lines: string[];
	if (font.overflow === "wrap") {
		const fit = Math.max(Math.min(font.max_lines, lineH ? Math.floor(availAcross / lineH) : 1), 1);
		lines = (cpl ? wrapText(text, cpl) : [""]).slice(0, fit).map((l) => l.slice(0, cpl));
	} else if (font.overflow === "ellipsis" && text.length > cpl) {
		lines = [cpl > 2 ? text.slice(0, Math.max(cpl - 2, 0)) + ".." : text.slice(0, cpl)];
	} else {
		lines = [text.slice(0, cpl)];
	}

	return {
		font: name,
		mul,
		charW,
		lineH,
		lines: lines.map((t, i) => ({
			text: t,
			u: alignOffset(avail, t.length * charW, font.align),
			v: i * lineH,
		})),
	};
}
