/**
 * @vitest-environment jsdom
 *
 * The closing dialog shows the summary of the closed shift, so closing the shift
 * must not close the dialog.
 */
import { expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const call = vi.hoisted(() => vi.fn(async () => ({ name: "POS-CS-1" })));
vi.mock("@/services/api", async (original) => ({ ...(await original<object>()), call }));

import { usePosStore } from "@/stores/posStore";

it("keeps the closing dialog open after closing the shift", async () => {
	setActivePinia(createPinia());
	const store = usePosStore();
	store.posOpeningShift = { name: "POS-OS-1" } as never;
	store.showClosingDialog = true;
	const result = await store.closeShift([]);
	expect(result).toEqual({ name: "POS-CS-1" });
	expect(store.showClosingDialog).toBe(true);
	expect(store.showOpeningDialog).toBe(true);
	expect(store.isReady).toBe(false);
});
