/**
 * @vitest-environment jsdom
 *
 * Closing a shift first sends the sales that wait on the device. A sale still waiting stops the
 * closing; a sale the server refused is only closed over after the cashier agrees.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

const { closeShift, showError, offline } = vi.hoisted(() => ({
	closeShift: vi.fn(),
	showError: vi.fn(),
	offline: {
		isSyncing: false,
		pendingInvoices: [] as Record<string, unknown>[],
		syncPendingInvoices: vi.fn(async () => {}),
		loadPendingInvoices: vi.fn(async () => {}),
	},
}));

vi.mock("@/services/api", () => ({ call: vi.fn(), showError, showSuccess: vi.fn(), showInfo: vi.fn() }));
vi.mock("@/services/userRights", () => ({ hasPermission: () => true }));
vi.mock("@/stores/cartSessionStore", () => ({
	useCartSessionStore: () => ({ shiftCloseBlocker: () => "", unfinishedCount: () => 0 }),
}));
vi.mock("@/stores/offlineStore", () => ({ useOfflineStore: () => offline }));
vi.mock("@/stores/posStore", () => ({
	usePosStore: () => ({
		showClosingDialog: true,
		cashModeOfPayment: "Cash",
		invoiceCurrency: "USD",
		giftCardMode: "",
		posOpeningShift: { name: "SHIFT-1" },
		fetchClosingData: async () => ({
			total_invoices: 1,
			expected_amounts: { Cash: { amount: 0, currency: "USD" } },
			opening_balances: { Cash: { amount: 0, currency: "USD" } },
		}),
		closeShift,
	}),
}));

import ClosingDialog from "@/components/dialogs/ClosingDialog.vue";

function sale(status: string, shift = "SHIFT-1", extra: Record<string, unknown> = {}) {
	return { status, data: { pos_opening_shift: shift, ...extra } };
}

async function pressClose() {
	document.body.innerHTML = "";
	mount(ClosingDialog, { attachTo: document.body });
	await flushPromises();
	const input = document.body.querySelector<HTMLInputElement>(
		"[data-testid=closing-input] input, input[data-testid=closing-input]",
	);
	if (input) {
		input.dispatchEvent(new Event("focus"));
		input.value = "0";
		input.dispatchEvent(new Event("input"));
		input.dispatchEvent(new Event("blur"));
		await flushPromises();
	}
	buttons("Close Shift")[0].click();
	await flushPromises();
}

function buttons(label: string) {
	return [...document.body.querySelectorAll("button")].filter((b) => b.textContent?.includes(label));
}

beforeEach(() => {
	vi.clearAllMocks();
	closeShift.mockResolvedValue({ name: "CLOSE-1" });
	offline.pendingInvoices = [];
});

describe("closing a shift with sales on the device", () => {
	it("sends what waits before closing", async () => {
		await pressClose();
		expect(offline.syncPendingInvoices).toHaveBeenCalled();
		expect(closeShift).toHaveBeenCalledTimes(1);
	});

	it("stops while a sale of the shift is still waiting", async () => {
		offline.pendingInvoices = [sale("pending")];
		await pressClose();
		expect(closeShift).not.toHaveBeenCalled();
		expect(String(showError.mock.calls[0][0])).toContain("still waiting");
	});

	it("ignores drafts and sales of other shifts", async () => {
		offline.pendingInvoices = [
			sale("pending", "SHIFT-0"),
			sale("pending", "SHIFT-1", { is_draft: true }),
		];
		await pressClose();
		expect(closeShift).toHaveBeenCalledTimes(1);
	});

	it("asks first when the server refused a sale", async () => {
		offline.pendingInvoices = [sale("dead_letter")];
		await pressClose();
		expect(closeShift).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain("Close the shift anyway?");

		const confirm = buttons("Close Shift").at(-1)!;
		confirm.click();
		await flushPromises();
		expect(closeShift).toHaveBeenCalledTimes(1);
	});
});
