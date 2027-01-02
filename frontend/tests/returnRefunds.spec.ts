/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

vi.mock("@/services/api", () => ({
	call: vi.fn(),
	default: { call: vi.fn() },
}));

const pos = vi.hoisted(() => ({
	taxes: [] as Array<Record<string, unknown>>,
	taxInclusiveMode: false,
	disableRoundedTotal: true,
	currency: "PKR",
	invoiceCurrency: "PKR",
	giftCards: { item: "GIFT-CARD" },
	profile: { name: "POS-1", warehouse: "Stores - T", currency: "PKR" },
	tenderModeFor: () => undefined,
}));

vi.mock("@/stores/posStore", () => ({ usePosStore: () => pos }));

import { useCartStore } from "@/stores/cartStore";
import { settleReturn } from "@/services/returnSettlement";

const line = (overrides: Record<string, unknown>) => ({
	item_code: "ITEM",
	item_name: "Item",
	rate: 50,
	qty: 1,
	uom: "Nos",
	...overrides,
});

describe("what a return pays back", () => {
	it("pays back only what was paid on a sale sold partly on credit", () => {
		const settlement = { grand_total: 20000, loyalty_amount: 0, returned_amount: 0, outstanding: 15000 };
		expect(settleReturn(settlement, -20000)).toEqual({ refund: 5000, loyalty: 0, owed: 15000, kept: 0 });
	});

	it("clears what is owed before paying anything back", () => {
		const settlement = { grand_total: 20000, loyalty_amount: 0, returned_amount: 0, outstanding: 15000 };
		expect(settleReturn(settlement, -10000)).toEqual({ refund: 0, loyalty: 0, owed: 10000, kept: 0 });
	});

	it("gives the points back as points, not as cash", () => {
		const settlement = { grand_total: 20000, loyalty_amount: 5000, returned_amount: 0, outstanding: 0 };
		expect(settleReturn(settlement, -20000)).toEqual({ refund: 15000, loyalty: 5000, owed: 0, kept: 0 });
	});

	it("gives points back in proportion to the goods, over several returns", () => {
		const first = settleReturn(
			{ grand_total: 20000, loyalty_amount: 5000, returned_amount: 0, outstanding: 0 },
			-8000,
		);
		expect(first).toEqual({ refund: 6000, loyalty: 2000, owed: 0, kept: 0 });
		const rest = settleReturn(
			{ grand_total: 20000, loyalty_amount: 5000, returned_amount: 8000, outstanding: 0 },
			-12000,
		);
		expect(rest).toEqual({ refund: 9000, loyalty: 3000, owed: 0, kept: 0 });
	});

	const spent = (used: number, returned = 0) => ({
		grand_total: 50000,
		loyalty_amount: 0,
		returned_amount: returned,
		outstanding: 0,
		spent_points: { eligible: 50000, factor: 1000, used, returned, value: 100 },
	});

	it("keeps the value of earned points the customer already spent", () => {
		expect(settleReturn(spent(40), -50000)).toEqual({ refund: 46000, loyalty: 0, owed: 0, kept: 4000 });
	});

	it("keeps nothing while the points left still cover what was spent", () => {
		expect(settleReturn(spent(40), -10000)).toEqual({ refund: 10000, loyalty: 0, owed: 0, kept: 0 });
	});

	it("keeps only the spent points each further return takes away", () => {
		expect(settleReturn(spent(40, 10000), -20000)).toEqual({
			refund: 18000,
			loyalty: 0,
			owed: 0,
			kept: 2000,
		});
	});
});

describe("filling a return cart", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		pos.taxes = [];
	});

	it("keeps two gift cards of one sale on their own lines and offers the card refund", () => {
		const cart = useCartStore();
		cart.startReturn({
			invoice: "SINV-1",
			customer: { name: "CUST" },
			lines: [
				line({ item_code: "GIFT-CARD", rate: 50, gift_card: "GC-A" }),
				line({ item_code: "GIFT-CARD", rate: 30, gift_card: "GC-B" }),
			],
			giftCardRefunds: [{ gift_card: "GC-A", masked_code: "****1", amount: 20 }],
		});

		expect(cart.items.map((row) => [row.gift_card, row.qty, row.rate])).toEqual([
			["GC-A", -1, 50],
			["GC-B", -1, 30],
		]);
		expect(cart.returnGiftCards).toHaveLength(1);
		expect(cart.giftCardTender).toBe(true);
	});

	it("does not merge a free unit into a paid one, so the refund is what was paid", () => {
		const cart = useCartStore();
		cart.startReturn({
			invoice: "SINV-2",
			customer: { name: "CUST" },
			lines: [line({ rate: 50 }), line({ rate: 0 })],
		});

		expect(cart.items.map((row) => [row.qty, row.rate])).toEqual([
			[-1, 50],
			[-1, 0],
		]);
		expect(cart.grandTotal).toBe(-50);
	});

	it("still merges lines sold at the same rate", () => {
		const cart = useCartStore();
		cart.startReturn({
			invoice: "SINV-3",
			customer: { name: "CUST" },
			lines: [line({ qty: 2 }), line({ qty: 1 })],
		});

		expect(cart.items.map((row) => row.qty)).toEqual([-3]);
	});

	it("proposes only the paid part of a partly paid sale", () => {
		const cart = useCartStore();
		cart.startReturn({
			invoice: "SINV-4",
			customer: { name: "CUST" },
			lines: [line({ rate: 20000 })],
			settlement: { grand_total: 20000, loyalty_amount: 0, returned_amount: 0, outstanding: 15000 },
		});

		expect(cart.returnRefund).toEqual({ refund: 5000, loyalty: 0, owed: 15000, kept: 0 });
	});
});

describe("cart amounts", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		pos.taxes = [];
	});

	it("takes a discount amount off every unit of the line, as ERPNext does", () => {
		const cart = useCartStore();
		cart.items = [
			{
				item_code: "ITEM",
				item_name: "Item",
				qty: 3,
				rate: 10000,
				uom: "Nos",
				discount_percentage: 0,
				discount_amount: 1000,
			},
		];

		expect(cart.subtotal).toBe(27000);
		expect(cart.grandTotal).toBe(27000);
	});

	it("keeps a box and single units of one item on their own lines", () => {
		const cart = useCartStore();
		cart.setCustomer({ name: "CUST" });
		const unit = { item_code: "ITEM", item_name: "Item", rate: 10, uom: "Nos", stock_uom: "Nos" };
		cart.addItem({ ...unit, uom: "Box", rate: 100, conversion_factor: 10, actual_qty: 999 } as never);
		cart.addItem({ ...unit, actual_qty: 999 } as never);
		cart.addItem({ ...unit, actual_qty: 999 } as never);

		expect(cart.items.map((row) => [row.uom, row.qty])).toEqual([
			["Box", 1],
			["Nos", 2],
		]);
		expect(cart.subtotal).toBe(120);
	});

	it("shows as the additional discount what it takes off a total with taxes", () => {
		pos.taxes = [{ description: "VAT", charge_type: "On Net Total", rate: 10, account_head: "VAT - T" }];
		const cart = useCartStore();
		cart.items = [
			{
				item_code: "ITEM",
				item_name: "Item",
				qty: 1,
				rate: 100,
				uom: "Nos",
				discount_percentage: 0,
				discount_amount: 0,
			},
		];
		cart.setDiscount("percentage", 10);

		expect(cart.additionalDiscount).toBeCloseTo(11);
		expect(cart.grandTotal).toBeCloseTo(99);
	});

	it("charges a tax on the previous row's total", () => {
		pos.taxes = [
			{
				description: "VAT",
				charge_type: "On Net Total",
				rate: 10,
				account_head: "VAT - T",
				row_id: "",
			},
			{
				description: "Levy",
				charge_type: "On Previous Row Total",
				rate: 5,
				account_head: "Levy - T",
				row_id: "1",
			},
		];
		const cart = useCartStore();
		cart.items = [
			{
				item_code: "ITEM",
				item_name: "Item",
				qty: 1,
				rate: 100,
				uom: "Nos",
				discount_percentage: 0,
				discount_amount: 0,
			},
		];

		expect(cart.calculatedTaxes.map((tax) => tax.amount)).toEqual([10, 5.5]);
		expect(cart.grandTotal).toBe(115.5);
	});

	it("splits an inclusive price over a tax on the previous row", () => {
		pos.taxInclusiveMode = true;
		pos.taxes = [
			{
				description: "VAT",
				charge_type: "On Net Total",
				rate: 10,
				account_head: "VAT - T",
				row_id: "",
			},
			{
				description: "Levy",
				charge_type: "On Previous Row Amount",
				rate: 50,
				account_head: "Levy - T",
				row_id: "1",
			},
		];
		const cart = useCartStore();
		cart.items = [
			{
				item_code: "ITEM",
				item_name: "Item",
				qty: 1,
				rate: 115,
				uom: "Nos",
				discount_percentage: 0,
				discount_amount: 0,
			},
		];

		expect(cart.calculatedTaxes.map((tax) => tax.amount)).toEqual([10, 5]);
		expect(cart.grandTotal).toBe(115);
		pos.taxInclusiveMode = false;
	});
});
