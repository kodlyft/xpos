/** Where each label sits on a printed row; mirrors `label_layout.py`. */
import type { LabelTemplate } from "./types";

export const MM_PER_INCH = 25.4;

export function mmToDots(mm: number, dpi: number): number {
	return Math.round((mm * dpi) / MM_PER_INCH);
}

export function dotsToMm(dots: number, dpi: number): number {
	return (dots * MM_PER_INCH) / dpi;
}

/** Width of one printed row. */
export function rollWidth(
	t: Pick<LabelTemplate, "left_margin" | "columns" | "label_width" | "column_gap">,
): number {
	return t.left_margin + t.columns * t.label_width + (t.columns - 1) * t.column_gap;
}

/** Top-left of label `col` on the printed row, in mm, with calibration offsets. */
export function columnOrigin(
	t: Pick<LabelTemplate, "left_margin" | "label_width" | "column_gap" | "offset_x" | "offset_y">,
	col: number,
): { x: number; y: number } {
	return {
		x: t.left_margin + col * (t.label_width + t.column_gap) + t.offset_x,
		y: t.offset_y,
	};
}

/** Split label copies into printed rows of `columns`. */
export function chunkRows<T>(labels: T[], columns: number): T[][] {
	const rows: T[][] = [];
	for (let i = 0; i < labels.length; i += columns) rows.push(labels.slice(i, i + columns));
	return rows;
}

export function round(value: number, places = 2): number {
	const f = 10 ** places;
	return Math.round(value * f) / f;
}
