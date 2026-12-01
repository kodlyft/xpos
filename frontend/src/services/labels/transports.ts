/** Getting a label job to the printer from the browser. */
import { printHtml } from "@/composables/usePrintInvoice";
import { buildTspl, fetchLabelData, sendToNetworkPrinter, type TemplateRef } from "./api";
import { buildPrintHtml, expandCopies } from "./renderLabel";
import type { LabelTemplate, PrintItem } from "./types";

export interface PrintOptions {
	posProfile?: string;
	calibration?: boolean;
}

export interface PrintResult {
	labels: number;
	warnings: string[];
}

function base64ToBytes(b64: string): Uint8Array {
	const bin = atob(b64);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return bytes;
}

interface UsbEndpoint {
	endpointNumber: number;
	direction: "in" | "out";
	type: "bulk" | "interrupt" | "isochronous";
}
interface UsbAlternate {
	interfaceClass: number;
	endpoints: UsbEndpoint[];
}
interface UsbInterface {
	interfaceNumber: number;
	alternate: UsbAlternate;
}
interface UsbDevice {
	vendorId: number;
	productId: number;
	productName?: string;
	opened: boolean;
	configuration: { interfaces: UsbInterface[] } | null;
	open(): Promise<void>;
	close(): Promise<void>;
	selectConfiguration(value: number): Promise<void>;
	claimInterface(n: number): Promise<void>;
	releaseInterface(n: number): Promise<void>;
	transferOut(endpoint: number, data: BufferSource): Promise<unknown>;
}
interface UsbApi {
	getDevices(): Promise<UsbDevice[]>;
	requestDevice(options: { filters: { classCode?: number }[] }): Promise<UsbDevice>;
}

const USB_KEY = "xpos-label-usb-printer";
const PRINTER_CLASS = 7;
const USB_CHUNK = 16 * 1024;

export function isWebUsbSupported(): boolean {
	return typeof navigator !== "undefined" && "usb" in navigator;
}

async function getUsbPrinter(forceChoose = false): Promise<UsbDevice> {
	const usb = (navigator as unknown as { usb?: UsbApi }).usb;
	if (!usb) throw new Error("This browser cannot reach USB printers. Use Chrome or Edge.");
	if (!forceChoose) {
		const saved = localStorage.getItem(USB_KEY);
		const devices = await usb.getDevices();
		const match = devices.find((d) => `${d.vendorId}:${d.productId}` === saved) ?? devices[0];
		if (match) return match;
	}
	const device = await usb.requestDevice({ filters: [] });
	localStorage.setItem(USB_KEY, `${device.vendorId}:${device.productId}`);
	return device;
}

export async function chooseUsbPrinter(): Promise<string> {
	const device = await getUsbPrinter(true);
	return device.productName || `${device.vendorId.toString(16)}:${device.productId.toString(16)}`;
}

export async function sendWebUsb(bytes: Uint8Array): Promise<void> {
	const device = await getUsbPrinter();
	if (!device.opened) await device.open();
	if (!device.configuration) await device.selectConfiguration(1);
	const interfaces = device.configuration?.interfaces ?? [];
	const candidates = interfaces
		.map((i) => ({
			i,
			out: i.alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk"),
		}))
		.filter((c) => c.out)
		.sort(
			(a, b) =>
				Number(b.i.alternate.interfaceClass === PRINTER_CLASS) -
				Number(a.i.alternate.interfaceClass === PRINTER_CLASS),
		);
	const target = candidates[0];
	if (!target?.out) throw new Error("No printer output found on this USB device.");

	await device.claimInterface(target.i.interfaceNumber);
	try {
		for (let i = 0; i < bytes.length; i += USB_CHUNK) {
			await device.transferOut(target.out.endpointNumber, bytes.slice(i, i + USB_CHUNK));
		}
	} finally {
		await device.releaseInterface(target.i.interfaceNumber).catch(() => undefined);
		await device.close().catch(() => undefined);
	}
}

/** Print labels with a template. */
export async function printWithTemplate(
	template: LabelTemplate,
	items: PrintItem[],
	options: PrintOptions = {},
): Promise<PrintResult> {
	const ref: TemplateRef = template.name || template;

	if (template.output_mode === "HTML") {
		if (options.calibration) {
			printHtml(buildPrintHtml(template, [], { calibration: true }));
			return { labels: template.columns, warnings: [] };
		}
		const data = await fetchLabelData(ref, items, options.posProfile);
		const copies = expandCopies(data.labels);
		if (!copies.length) return { labels: 0, warnings: data.warnings };
		printHtml(buildPrintHtml(template, copies));
		return { labels: copies.length, warnings: data.warnings };
	}

	if (template.transport === "Network") {
		if (!template.name) throw new Error("Save the template before printing to a network printer.");
		return sendToNetworkPrinter(template.name, items, options);
	}

	const job = await buildTspl(ref, items, options);
	await sendWebUsb(base64ToBytes(job.data));
	return { labels: job.labels, warnings: job.warnings };
}
