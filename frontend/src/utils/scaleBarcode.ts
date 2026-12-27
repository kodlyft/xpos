export interface ScaleBarcodeSettings {
	prefix?: string;
	prefix_included_or_not?: number;
	no_of_prefix_characters?: number;
	item_code_starting_digit?: number;
	item_code_total_digits?: number;
	weight_starting_digit?: number;
	weight_total_digits?: number;
	weight_decimals?: number;
	price_included_in_barcode_or_not?: number;
	price_starting_digit?: number;
	price_total_digit?: number;
	price_decimals?: number;
}

export interface ScaleBarcodeData {
	item_code: string;
	qty?: number;
	price?: number;
}

function numericSegment(barcode: string, start = 0, length = 0, decimals = 0): number | undefined {
	if (!start || !length) return undefined;
	const from = Math.max(start - 1, 0);
	const to = from + length;
	if (barcode.length < to) return undefined;
	let text = barcode.slice(from, to);
	if (decimals > 0) {
		if (barcode.length < to + decimals) return undefined;
		text = `${text}.${barcode.slice(to, to + decimals)}`;
	}
	const value = Number(text);
	return Number.isFinite(value) ? value : 0;
}

/** Read a scale label the way the server's ``parse_scale_barcode_data`` does. */
export function parseScaleBarcode(
	barcode: string,
	settings: ScaleBarcodeSettings | null | undefined,
): ScaleBarcodeData | null {
	const value = (barcode || "").trim();
	if (!value || !settings) return null;

	const prefix = (settings.prefix || "").trim();
	if (prefix && !value.startsWith(prefix)) return null;

	const prefixLength = settings.prefix_included_or_not ? settings.no_of_prefix_characters || 0 : 0;
	if (prefixLength && value.length < prefixLength) return null;

	const itemStart = settings.item_code_starting_digit || 0;
	const itemDigits = settings.item_code_total_digits || 0;
	if (!itemStart || !itemDigits) return null;
	const from = itemStart - 1;
	if (value.length < from + itemDigits) return null;

	const data: ScaleBarcodeData = { item_code: value.slice(from, from + itemDigits) };

	const qty = numericSegment(
		value,
		settings.weight_starting_digit,
		settings.weight_total_digits,
		settings.weight_decimals,
	);
	if (qty !== undefined) data.qty = qty;
	if (settings.weight_starting_digit && settings.weight_total_digits && qty === undefined) return null;

	if (settings.price_included_in_barcode_or_not) {
		const price = numericSegment(
			value,
			settings.price_starting_digit,
			settings.price_total_digit,
			settings.price_decimals,
		);
		if (price !== undefined) data.price = price;
	}

	return data;
}
