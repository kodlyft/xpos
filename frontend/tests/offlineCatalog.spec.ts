/**
 * @vitest-environment jsdom
 *
 * Without the server the till still finds what it saved: a weighed item from its scale label,
 * and the default customer.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import Dexie from "dexie";
import { IDBFactory } from "fake-indexeddb";
import { createPinia, setActivePinia } from "pinia";

const { call } = vi.hoisted(() => ({ call: vi.fn() }));

vi.mock("@/services/api", () => ({
	call,
	isNetworkError: (e: unknown) => (e as Error)?.message === "__offline__",
	showError: vi.fn(),
}));
vi.mock("@/utils", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/utils")>()),
	isOnline: () => false,
}));
vi.mock("@/stores/posStore", () => ({
	usePosStore: () => ({ useOfflineMode: true, warehouse: "Stores", profileName: "Main" }),
}));
vi.mock("@/stores/settingsStore", () => ({ useSettingsStore: () => ({ itemSearchFields: ["item_name"] }) }));

import { parseScaleBarcode } from "@/utils/scaleBarcode";

const SCALE = {
	prefix: "2",
	prefix_included_or_not: 1,
	no_of_prefix_characters: 1,
	item_code_starting_digit: 2,
	item_code_total_digits: 6,
	weight_starting_digit: 8,
	weight_total_digits: 2,
	weight_decimals: 3,
};

const CHEESE = {
	item_code: "001001",
	item_name: "Cheese",
	item_group: "G",
	stock_uom: "Kg",
	rate: 40,
	barcodes: [],
};

async function load() {
	vi.resetModules();
	globalThis.indexedDB = new IDBFactory();
	Dexie.dependencies.indexedDB = globalThis.indexedDB;
	const idb = await import("@/services/idbService");
	const { useItemStore } = await import("@/stores/itemStore");
	const { getCustomer } = await import("@/utils");
	setActivePinia(createPinia());
	return { idb, store: useItemStore(), getCustomer };
}

beforeEach(() => {
	call.mockReset();
	(window as any).xpos = { boot: { xpos_scale_barcode: SCALE } };
});

describe("scale labels", () => {
	it("reads the item and weight the way the server does", () => {
		expect(parseScaleBarcode("2001001002053", SCALE)).toEqual({ item_code: "001001", qty: 0.205 });
		expect(parseScaleBarcode("2001001012345", SCALE)?.qty).toBe(1.234);
		expect(parseScaleBarcode("3001001002053", SCALE)).toBeNull();
		expect(parseScaleBarcode("2001001", SCALE)).toBeNull();
	});

	it("takes the price from the label when it carries one", () => {
		const settings = {
			...SCALE,
			price_included_in_barcode_or_not: 1,
			price_starting_digit: 13,
			price_total_digit: 3,
			price_decimals: 2,
		};
		expect(parseScaleBarcode("20010010020512345", settings)).toEqual({
			item_code: "001001",
			qty: 0.205,
			price: 123.45,
		});
	});

	it("adds a weighed item from a scale label without the server", async () => {
		const { idb, store } = await load();
		await idb.db.items.bulkPut([CHEESE] as never[]);
		idb.invalidateCatalogIndex();

		expect(await store.searchByBarcode("2001001002053")).toMatchObject({
			item_code: "001001",
			barcode: "2001001002053",
			uom: "Kg",
			conversion_factor: 1,
			qty: 0.205,
			is_scale_barcode: true,
			rate: 40,
		});
		expect(await store.searchByBarcode("2999999002053")).toBeNull();
	});

	it("prices a label that carries its price at that price", async () => {
		(window as any).xpos.boot.xpos_scale_barcode = {
			...SCALE,
			price_included_in_barcode_or_not: 1,
			price_starting_digit: 13,
			price_total_digit: 3,
			price_decimals: 2,
		};
		const { idb, store } = await load();
		await idb.db.items.bulkPut([CHEESE] as never[]);
		idb.invalidateCatalogIndex();

		const line = await store.searchByBarcode("20010010050001000");
		expect(line).toMatchObject({ qty: 0.5, is_scale_barcode: true });
		expect(line?.rate).toBeCloseTo(20);
	});
});

describe("default customer", () => {
	it("is loaded from the device when the server cannot be reached", async () => {
		const { idb, getCustomer } = await load();
		await idb.db.customers.put({ name: "Walk-in", customer_name: "Walk-in Customer" } as never);
		call.mockRejectedValue(new Error("__offline__"));
		expect(await getCustomer("Walk-in")).toMatchObject({ customer_name: "Walk-in Customer" });
	});

	it("is still reported missing when the server says so", async () => {
		const { getCustomer } = await load();
		call.mockRejectedValue(new Error("Customer Nobody not found"));
		await expect(getCustomer("Nobody")).rejects.toThrow("not found");
	});
});
