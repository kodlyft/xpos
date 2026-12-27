/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { setActivePinia, createPinia } from "pinia";

vi.mock("@/services/api", () => ({
	call: vi.fn(),
	default: { call: vi.fn() },
	showError: vi.fn(),
	showSuccess: vi.fn(),
	showInfo: vi.fn(),
}));

vi.mock("@/services/dbBridge", () => ({
	getCachedItemByCode: vi.fn(async () => null),
	getCachedStockForItem: vi.fn(async () => null),
}));

const pos = reactive({
	taxes: [] as unknown[],
	taxInclusiveMode: false,
	profileName: "POS-1",
	companyName: "Test Co",
	sellingPriceList: "Standard Selling",
	warehouse: "Stores - TC",
	currency: "USD",
	currencySymbol: "$",
	disableRoundedTotal: true,
	allowChangePostingDate: true,
	blockSaleBeyondAvailableQty: false,
	stockSettings: { allow_negative_stock: true },
	posProfile: {} as Record<string, unknown>,
});
vi.mock("@/stores/posStore", () => ({ usePosStore: vi.fn(() => pos) }));

vi.mock("@/services/pricingService", () => ({
	resolveCartPricing: vi.fn(async () => ({
		updates: [],
		free_lines: [],
		invoice_updates: {
			additional_discount_percentage: 0,
			discount_amount: 0,
			apply_discount_on: "Grand Total",
			from_pricing_rule: false,
		},
		source: "server",
	})),
	refreshPricingRuleSnapshot: vi.fn(async () => []),
}));

import { useCartStore } from "@/stores/cartStore";
import { localDate, nowDate } from "@/utils/datetime";
import type { POSItem } from "@/types/pos.types";

function posItem(code: string): POSItem {
	return {
		item_code: code,
		item_name: code,
		rate: 10,
		uom: "Nos",
		stock_uom: "Nos",
		is_stock_item: false,
	} as POSItem;
}

const originalTz = process.env.TZ;

beforeEach(() => {
	setActivePinia(createPinia());
	process.env.TZ = "America/New_York";
	(window as unknown as { xpos: unknown }).xpos = { boot: { time_zone: { system: "America/New_York" } } };
});

afterEach(() => {
	vi.useRealTimers();
	process.env.TZ = originalTz;
	delete (window as unknown as { xpos?: unknown }).xpos;
});

describe("local dates in a UTC-5 shop", () => {
	it("dates an evening record today, not tomorrow in UTC", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-24T01:30:00Z"));

		expect(nowDate()).toBe("2026-12-23");
	});

	it("shows a stored date on its own day", () => {
		const shown = localDate("2026-12-23");

		expect([shown.getFullYear(), shown.getMonth(), shown.getDate()]).toEqual([2026, 11, 23]);
	});

	it("leaves datetimes and other values to the Date parser", () => {
		expect(localDate("2026-12-23 22:15:00").getHours()).toBe(22);
		expect(Number.isNaN(localDate("not a date").getTime())).toBe(true);
	});

	it("renews the posting date with the first item of the next day", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-23T18:00:00Z"));
		const cart = useCartStore();
		expect(cart.postingDate).toBe("2026-12-23");

		vi.setSystemTime(new Date("2026-12-24T14:00:00Z"));
		cart.addItem(posItem("ITEM-A"));
		expect(cart.postingDate).toBe("2026-12-24");

		cart.postingDate = "2026-12-20";
		cart.addItem(posItem("ITEM-B"));
		expect(cart.postingDate).toBe("2026-12-20");
	});

	it("renews the posting date when the first line comes from the batch or serial picker", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-23T18:00:00Z"));
		const cart = useCartStore();

		vi.setSystemTime(new Date("2026-12-24T14:00:00Z"));
		cart.addItemWithDetails(posItem("ITEM-A"), 2, 10, "Nos", "", "BATCH-1");
		expect(cart.postingDate).toBe("2026-12-24");
	});
});
