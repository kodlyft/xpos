/**
 * @vitest-environment jsdom
 *
 * Without the server the till still finds what it saved: items by any of their barcodes or by a
 * scale label, the default customer, and every customer a search did not return.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { saved, call, bridge } = vi.hoisted(() => ({
	saved: { items: [] as Record<string, unknown>[], customers: [] as Record<string, unknown>[] },
	call: vi.fn(),
	bridge: {} as Record<string, ReturnType<typeof vi.fn>>,
}));

vi.mock("@/services/api", () => ({
	call,
	isNetworkError: (e: unknown) => (e as Error)?.message === "__offline__",
}));
vi.mock("@/services/electronBridge", () => ({ isElectron: () => false }));
vi.mock("@/stores/posStore", () => ({
	usePosStore: () => ({ useOfflineMode: true, defaultCustomer: "Walk-in", warehouse: "Stores" }),
}));
vi.mock("@/stores/settingsStore", () => ({ useSettingsStore: () => ({}) }));
vi.mock("@/services/dbBridge", () => {
	Object.assign(bridge, {
		getCachedItems: vi.fn(async () => saved.items),
		getCustomer: vi.fn(async (name: string) => saved.customers.find((c) => c.name === name) ?? null),
		upsertCustomers: vi.fn(async (rows: Record<string, unknown>[]) => {
			for (const row of rows) {
				saved.customers = [...saved.customers.filter((c) => c.name !== row.name), row];
			}
		}),
		cacheCustomers: vi.fn(async (rows: Record<string, unknown>[]) => {
			saved.customers = [...rows];
		}),
		getCachedCustomers: vi.fn(async () => saved.customers),
		searchCachedCustomers: vi.fn(async () => saved.customers),
	});
	return bridge;
});

import { parseScaleBarcode } from "@/utils/scaleBarcode";
import { useItemStore } from "@/stores/itemStore";
import { useCustomerStore } from "@/stores/customerStore";
import { getCustomer } from "@/utils";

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

beforeEach(() => {
	setActivePinia(createPinia());
	vi.clearAllMocks();
	call.mockReset();
	saved.customers = [];
	saved.items = [
		{
			item_code: "001001",
			item_name: "Cheese",
			stock_uom: "Kg",
			rate: 40,
			barcodes: [],
			uoms: [],
		},
		{
			item_code: "SOAP",
			item_name: "Soap",
			stock_uom: "Nos",
			rate: 2,
			barcode: "111",
			barcodes: [
				{ barcode: "111", uom: "Nos" },
				{ barcode: "222", uom: "Box" },
			],
			uoms: [{ uom: "Box", conversion_factor: 12 }],
		},
	];
	(window as any).xpos = { boot: { xpos_scale_barcode: SCALE } };
	Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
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
});

describe("barcodes without the server", () => {
	it("finds an item by its second barcode, in that barcode's unit", async () => {
		const item = await useItemStore().searchByBarcode("222");
		expect(item).toMatchObject({ item_code: "SOAP", uom: "Box", rate: 24, barcode: "222" });
	});

	it("adds a weighed item from a scale label", async () => {
		const item = await useItemStore().searchByBarcode("2001001002053");
		expect(item).toMatchObject({ item_code: "001001", qty: 0.205, is_scale_barcode: true, rate: 40 });
	});

	it("answers nothing for a code it does not know", async () => {
		expect(await useItemStore().searchByBarcode("999")).toBeNull();
	});
});

describe("saved customers", () => {
	it("keeps the other customers when a search returns only a few", async () => {
		Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
		saved.customers = [{ name: "Walk-in" }, { name: "Ali" }];
		call.mockResolvedValue([{ name: "Sara" }]);

		await useCustomerStore().searchCustomers("Sa");

		expect(bridge.cacheCustomers).not.toHaveBeenCalled();
		expect(saved.customers.map((c) => c.name).sort()).toEqual(["Ali", "Sara", "Walk-in"]);
	});

	it("loads the default customer from the device when the server cannot be reached", async () => {
		saved.customers = [{ name: "Walk-in", customer_name: "Walk-in Customer" }];
		call.mockRejectedValue(new Error("__offline__"));
		expect(await getCustomer("Walk-in")).toMatchObject({ customer_name: "Walk-in Customer" });
	});

	it("still reports a customer the server says is missing", async () => {
		call.mockRejectedValue(new Error("Customer Nobody not found"));
		await expect(getCustomer("Nobody")).rejects.toThrow("not found");
	});
});
