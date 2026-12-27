/**
 * @vitest-environment jsdom
 *
 * A till reloaded without the server opens from the saved page: as the user the page was saved
 * for, never as a guest, and only with that user's own saved shift.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { call, savedShift } = vi.hoisted(() => ({
	call: vi.fn(),
	savedShift: { value: null as Record<string, any> | null },
}));

vi.mock("@/services/api", () => ({ call }));
vi.mock("@/services/electronBridge", () => ({ isElectron: () => false }));
vi.mock("@/services/userRights", () => ({
	loadPermissions: vi.fn(async () => {}),
	resetPermissions: vi.fn(),
	hasPermission: () => true,
}));
vi.mock("@/services/dbBridge", () => ({
	cachePOSData: vi.fn(),
	getCachedPOSData: vi.fn(async () => savedShift.value),
	clearCachedPOSData: vi.fn(async () => {}),
	cacheReceiptContext: vi.fn(),
}));
vi.mock("@/stores/settingsStore", () => ({
	useSettingsStore: () => ({ fetchSettings: vi.fn().mockResolvedValue(undefined), reset: vi.fn() }),
}));

import { useAuthStore } from "@/stores/authStore";
import { usePosStore } from "@/stores/posStore";

const cacheDelete = vi.fn(async () => true);

function bootAs(user: string) {
	(window as any).xpos = {
		boot: { user: { name: user }, user_info: { [user]: { user_fullname: "Cashier One" } } },
	};
}

function shiftOf(user: string) {
	return {
		pos_opening_shift: { name: "SHIFT-1", user },
		pos_profile: { name: "Till 1", use_offline_mode: 1 },
		company: { name: "Acme" },
	};
}

beforeEach(() => {
	setActivePinia(createPinia());
	vi.clearAllMocks();
	call.mockReset();
	call.mockRejectedValue(new Error("__offline__"));
	vi.stubGlobal("caches", { delete: cacheDelete, open: vi.fn() });
	Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
	savedShift.value = null;
	globalThis.__ = ((text: string) => text) as any;
});

describe("reload without the server", () => {
	it("signs in as the user the page was saved for", async () => {
		bootAs("cashier@example.com");
		const auth = useAuthStore();
		expect(await auth.checkAuth()).toBe(true);
		expect(auth.userName).toBe("cashier@example.com");
		expect(auth.userFullName).toBe("Cashier One");
	});

	it("does not sign in from a guest page", async () => {
		bootAs("Guest");
		expect(await useAuthStore().checkAuth()).toBe(false);
	});

	it("opens the saved shift of the same user", async () => {
		bootAs("cashier@example.com");
		await useAuthStore().checkAuth();
		savedShift.value = shiftOf("cashier@example.com");
		const pos = usePosStore();
		await pos.checkExistingShift();
		expect(pos.posOpeningShift?.name).toBe("SHIFT-1");
		expect(pos.showOpeningDialog).toBe(false);
	});

	it("never opens a saved shift of another user", async () => {
		bootAs("second@example.com");
		await useAuthStore().checkAuth();
		savedShift.value = shiftOf("cashier@example.com");
		const pos = usePosStore();
		await pos.checkExistingShift();
		expect(pos.posOpeningShift).toBeNull();
		expect(pos.showOpeningDialog).toBe(true);
	});

	it("deletes the saved page when the server says the session is over", async () => {
		Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
		bootAs("cashier@example.com");
		call.mockReset();
		call.mockResolvedValue("Guest");
		expect(await useAuthStore().checkAuth()).toBe(false);
		expect(cacheDelete).toHaveBeenCalledWith("xpos-html-cache");
	});
});
