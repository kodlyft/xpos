/** Barcode label template model. */

export type ElementType = "text" | "barcode" | "qr" | "line" | "rect";
export type Rotation = 0 | 90 | 180 | 270;
export type Align = "left" | "center" | "right";
export type Overflow = "shrink" | "wrap" | "clip" | "ellipsis";
export type Symbology = "auto" | "code128" | "ean13" | "ean8" | "upca" | "code39" | "itf";
export type TsplFont = "1" | "2" | "3" | "4" | "5";
export type OutputMode = "HTML" | "TSPL";
export type Transport = "Network" | "WebUSB";

export interface LabelFont {
	family: "mono" | "sans";
	size_pt: number;
	bold: boolean;
	align: Align;
	overflow: Overflow;
	max_lines: number;
	tspl_font: TsplFont;
	tspl_mul: number;
}

export interface BarcodeOptions {
	symbology: Symbology;
	source: string;
	show_text: boolean;
	text_size_pt: number;
	narrow_dots: number;
	align: Align;
}

export interface LabelElement {
	id: string;
	type: ElementType;
	x: number;
	y: number;
	w: number;
	h: number;
	rotation: Rotation;
	content?: string;
	font?: LabelFont;
	barcode?: BarcodeOptions;
	stroke_mm?: number;
}

export interface ElementPatch {
	id: string;
	patch: Partial<LabelElement>;
}

export type HtmlMedia = "Labels with gaps" | "Continuous";

export interface LabelTemplate {
	name: string;
	template_name: string;
	label_width: number;
	label_height: number;
	columns: number;
	column_gap: number;
	row_gap: number;
	left_margin: number;
	offset_x: number;
	offset_y: number;
	output_mode: OutputMode;
	/** HTML only: turn the page for drivers that rotate landscape pages. */
	html_page_rotation: 0 | 90 | 270;
	/** HTML only: page is one label, or label plus row gap on continuous media. */
	html_media: HtmlMedia;
	dpi: number;
	transport: Transport;
	printer_ip?: string;
	printer_port?: number;
	has_network_printer?: boolean;
	tspl_direction: number;
	tspl_speed: number;
	tspl_density: number;
	price_list: string;
	price_decimals: number;
	show_currency_symbol: boolean;
	is_default: boolean;
	pos_profile: string;
	elements: LabelElement[];
}

export interface ElementImage {
	uri: string;
	width?: number;
	height?: number;
	symbology?: string;
	/** Horizontal alignment offset inside the element, mm */
	offset?: number;
}

export interface LabelRecord {
	item_code: string;
	qty: number;
	values: Record<string, string | number>;
	images: Record<string, ElementImage>;
}

export interface LabelDataResponse {
	template: LabelTemplate;
	labels: LabelRecord[];
	warnings: string[];
}

export interface LabelField {
	fieldname: string;
	label: string;
	/** "Label", "Item", or the linked DocType for `link_field.field` entries */
	group: string;
	/** DocType an Item Link field points to. */
	link_doctype?: string | null;
}

export interface PrintItem {
	item_code: string;
	barcode?: string;
	barcode_type?: string;
	qty: number;
}

export function defaultFont(): LabelFont {
	return {
		family: "mono",
		size_pt: 8,
		bold: true,
		align: "left",
		overflow: "shrink",
		max_lines: 1,
		tspl_font: "2",
		tspl_mul: 1,
	};
}

export function defaultBarcode(): BarcodeOptions {
	return {
		symbology: "auto",
		source: "{{barcode}}",
		show_text: true,
		text_size_pt: 8,
		narrow_dots: 0,
		align: "center",
	};
}

export function newTemplate(name = ""): LabelTemplate {
	return {
		name: "",
		template_name: name,
		label_width: 32,
		label_height: 25,
		columns: 3,
		column_gap: 2,
		row_gap: 2,
		left_margin: 1,
		offset_x: 0,
		offset_y: 0,
		output_mode: "HTML",
		html_page_rotation: 0,
		html_media: "Labels with gaps",
		dpi: 203,
		transport: "WebUSB",
		printer_ip: "",
		printer_port: 9100,
		tspl_direction: 1,
		tspl_speed: 4,
		tspl_density: 8,
		price_list: "",
		price_decimals: 0,
		show_currency_symbol: false,
		is_default: false,
		pos_profile: "",
		elements: [],
	};
}
