/** Server calls for label templates and label data (`xpos/x_pos/api/label_designer.py`). */
import { call } from "@/services/api";
import type { LabelDataResponse, LabelField, LabelTemplate, PrintItem } from "./types";

const API = "xpos.x_pos.api.label_designer";
const DOCTYPE = "XPOS Label Template";

/** Saved template name, or the unsaved template itself (designer preview / test print). */
export type TemplateRef = string | LabelTemplate;

function templateArg(ref: TemplateRef): string {
	return typeof ref === "string" ? ref : JSON.stringify({ ...ref, layout_json: ref.elements });
}

export function fetchTemplates(): Promise<LabelTemplate[]> {
	return call<LabelTemplate[]>(`${API}.get_templates`);
}

export function fetchDefaultTemplateName(posProfile?: string): Promise<string | null> {
	return call<string | null>(`${API}.get_default_template`, { pos_profile: posProfile || undefined });
}

export function fetchLabelFields(): Promise<LabelField[]> {
	return call<LabelField[]>(`${API}.get_label_fields`);
}

/** Fields of the record an Item Link field points to, as `link_field.field` names. */
export function fetchLinkFields(linkField: string): Promise<LabelField[]> {
	return call<LabelField[]>(`${API}.get_link_fields`, { link_field: linkField });
}

export function fetchLabelData(
	ref: TemplateRef,
	items: PrintItem[],
	posProfile?: string,
): Promise<LabelDataResponse> {
	return call<LabelDataResponse>(`${API}.get_label_data`, {
		template: templateArg(ref),
		items: JSON.stringify(items),
		pos_profile: posProfile || undefined,
	});
}

export interface TsplJob {
	tspl: string;
	/** base64 of the bytes to send to the printer */
	data: string;
	labels: number;
	warnings: string[];
}

export function buildTspl(
	ref: TemplateRef,
	items: PrintItem[],
	options: { posProfile?: string; calibration?: boolean } = {},
): Promise<TsplJob> {
	return call<TsplJob>(`${API}.build_tspl`, {
		template: templateArg(ref),
		items: JSON.stringify(items),
		pos_profile: options.posProfile || undefined,
		calibration: options.calibration ? 1 : 0,
	});
}

export function sendToNetworkPrinter(
	templateName: string,
	items: PrintItem[],
	options: { posProfile?: string; calibration?: boolean } = {},
): Promise<{ labels: number; warnings: string[] }> {
	return call(`${API}.send_to_network_printer`, {
		template: templateName,
		items: JSON.stringify(items),
		pos_profile: options.posProfile || undefined,
		calibration: options.calibration ? 1 : 0,
	});
}

/** DocType fields from the template model (Select fields are strings on the server). */
function toDocFields(t: LabelTemplate): Record<string, unknown> {
	return {
		template_name: t.template_name.trim(),
		is_default: t.is_default ? 1 : 0,
		pos_profile: t.pos_profile || null,
		label_width: t.label_width,
		label_height: t.label_height,
		columns: t.columns,
		column_gap: t.column_gap,
		row_gap: t.row_gap,
		left_margin: t.left_margin,
		offset_x: t.offset_x,
		offset_y: t.offset_y,
		output_mode: t.output_mode,
		html_page_rotation: String(t.html_page_rotation || 0),
		html_media: t.html_media || "Labels with gaps",
		dpi: String(t.dpi),
		transport: t.transport,
		printer_ip: t.printer_ip || null,
		printer_port: t.printer_port || 9100,
		tspl_direction: String(t.tspl_direction),
		tspl_speed: t.tspl_speed,
		tspl_density: t.tspl_density,
		price_list: t.price_list || null,
		price_decimals: t.price_decimals,
		show_currency_symbol: t.show_currency_symbol ? 1 : 0,
		layout_json: JSON.stringify(t.elements),
	};
}

/** Insert a new template, or update the saved one. */
export async function saveTemplate(t: LabelTemplate): Promise<string> {
	if (t.name) {
		await call("frappe.client.set_value", { doctype: DOCTYPE, name: t.name, fieldname: toDocFields(t) });
		return t.name;
	}
	const doc = await call<{ name: string }>("frappe.client.insert", {
		doc: { doctype: DOCTYPE, ...toDocFields(t) },
	});
	return doc.name;
}

export function deleteTemplate(name: string): Promise<unknown> {
	return call("frappe.client.delete", { doctype: DOCTYPE, name });
}
