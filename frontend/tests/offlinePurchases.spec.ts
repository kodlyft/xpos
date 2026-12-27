/**
 * @vitest-environment jsdom
 *
 * A purchase order made without the server waits on the device and is sent once, under the
 * local id it was given, so a lost answer never creates a second order.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { queue, suppliers, call } = vi.hoisted(() => ({
	queue: { rows: [] as Record<string, any>[] },
	suppliers: { rows: [] as Record<string, any>[] },
	call: vi.fn(),
}));

vi.mock("@/services/api", () => ({ call, showSuccess: vi.fn(), showError: vi.fn() }));
vi.mock("@/stores/posStore", () => ({
	usePosStore: () => ({
		profileName: "Till 1",
		companyName: "Acme",
		warehouse: "Stores",
		posProfile: {},
	}),
}));
vi.mock("@/services/dbBridge", () => ({
	addPendingPurchase: vi.fn(async (record: Record<string, any>) => {
		const row = { ...record, id: queue.rows.length + 1, status: "pending", retry_count: 0 };
		queue.rows.push(row);
		return { id: row.id };
	}),
	getAllPendingPurchases: vi.fn(async () => queue.rows.map((r) => ({ ...r }))),
	updatePendingPurchase: vi.fn(async (id: number, updates: Record<string, unknown>) => {
		Object.assign(queue.rows.find((r) => r.id === id) ?? {}, updates);
	}),
	deletePendingPurchase: vi.fn(async (id: number) => {
		queue.rows = queue.rows.filter((r) => r.id !== id);
	}),
	countPendingPurchases: vi.fn(async () => queue.rows.length),
	cacheSuppliers: vi.fn(async (rows: Record<string, any>[]) => {
		suppliers.rows = [...rows];
	}),
	upsertSuppliers: vi.fn(async (rows: Record<string, any>[]) => {
		for (const row of rows) {
			suppliers.rows = [...suppliers.rows.filter((s) => s.name !== row.name), row];
		}
	}),
	searchCachedSuppliers: vi.fn(async () => suppliers.rows),
	addCachedSupplier: vi.fn(),
	searchCachedItems: vi.fn(async () => [
		{ item_code: "RICE", item_name: "Rice", stock_uom: "Kg", rate: 5, uoms: [] },
	]),
	getCachedItemByCode: vi.fn(async () => null),
}));

import { usePurchaseStore } from "@/stores/purchaseStore";

function fillOrder(store: ReturnType<typeof usePurchaseStore>) {
	store.selectedSupplier = { name: "SUP-1", supplier_name: "Supplier One" } as any;
	store.addToCart({ item_code: "RICE", item_name: "Rice", stock_uom: "Kg" } as any, 2);
}

beforeEach(() => {
	setActivePinia(createPinia());
	vi.clearAllMocks();
	call.mockReset();
	queue.rows = [];
	suppliers.rows = [{ name: "SUP-OLD", supplier_name: "Old Supplier" }];
	Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("purchase orders without the server", () => {
	it("queues the order when the server cannot be reached, then sends it once with its local id", async () => {
		call.mockImplementation(async (method: string) => {
			if (method === "xpos.x_pos.api.purchase_orders.create_purchase_order") {
				throw new Error("__offline__");
			}
			return {};
		});
		const store = usePurchaseStore();
		fillOrder(store);
		await store.createPurchaseOrder();

		expect(queue.rows).toHaveLength(1);
		const localId = queue.rows[0].data.local_id;
		expect(localId).toMatch(/^po_[0-9a-f]{32}$/);

		await store.syncPendingPurchases();
		await store.syncPendingPurchases();
		expect(queue.rows[0]).toMatchObject({ status: "pending", retry_count: 0 });

		call.mockReset();
		call.mockResolvedValue({ purchase_order: "PO-1" });
		await store.syncPendingPurchases();
		expect(queue.rows).toHaveLength(0);
		const sent = call.mock.calls.filter(
			([method]) => method === "xpos.x_pos.api.purchase_orders.create_purchase_order",
		);
		expect(sent).toHaveLength(1);
		expect(JSON.parse(sent[0][1].data).local_id).toBe(localId);
	});

	it("counts a refusal by the server as a failed attempt", async () => {
		const store = usePurchaseStore();
		queue.rows = [{ id: 1, type: "purchase_order", status: "pending", retry_count: 0, data: {} }];
		call.mockRejectedValue(new Error("Supplier is required."));
		await store.syncPendingPurchases();
		expect(queue.rows[0]).toMatchObject({ status: "failed", retry_count: 1 });

		await store.syncPendingPurchases();
		await store.syncPendingPurchases();
		await store.syncPendingPurchases();
		expect(call).toHaveBeenCalledTimes(3);
		expect(queue.rows[0].retry_count).toBe(3);

		call.mockResolvedValue({ purchase_order: "PO-2" });
		expect(await store.retryPendingPurchase(1)).toBe(true);
		expect(queue.rows).toHaveLength(0);
	});

	it("adds searched suppliers to the saved list and replaces it only with the full list", async () => {
		const store = usePurchaseStore();
		call.mockResolvedValueOnce([{ name: "SUP-NEW", supplier_name: "New Supplier" }]);
		await store.searchSuppliers("New");
		expect(suppliers.rows.map((s) => s.name).sort()).toEqual(["SUP-NEW", "SUP-OLD"]);

		call.mockResolvedValueOnce([{ name: "SUP-ALL", supplier_name: "Everyone" }]);
		await store.cacheAllSuppliers();
		expect(call).toHaveBeenLastCalledWith("xpos.x_pos.api.purchase_orders.search_suppliers", {
			search_text: "",
			limit: 0,
		});
		expect(suppliers.rows.map((s) => s.name)).toEqual(["SUP-ALL"]);
	});

	it("offers saved suppliers and items when the server cannot be reached", async () => {
		const store = usePurchaseStore();
		expect(await store.offlineSupplierOptions("old")).toEqual([
			{ value: "SUP-OLD", label: "SUP-OLD", description: "Old Supplier" },
		]);
		expect(await store.offlineItemOptions("ri")).toEqual([
			{ value: "RICE", label: "RICE", description: "Rice" },
		]);

		store.selectedSupplierName = "SUP-OLD";
		expect(store.selectedSupplier?.supplier_name).toBe("Old Supplier");
	});
});
