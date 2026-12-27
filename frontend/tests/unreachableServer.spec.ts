/**
 * @vitest-environment jsdom
 *
 * A proxy that answers 502 or 504 means the server could not be reached, the same as a missing
 * network: the call fails as offline, so the till queues the sale instead of refusing it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/composables/useToast", () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
	showInfo: vi.fn(),
}));
vi.mock("@/services/electronBridge", () => ({
	isElectron: () => false,
	getApiBaseUrlSync: () => "",
	getApiCredentialsSync: () => ({}),
}));
vi.mock("@/services/errorLog", () => ({ captureError: vi.fn() }));
vi.mock("@/services/idbService", () => ({ getMeta: vi.fn() }));
vi.mock("@/composables/useCurrency", () => ({ formatWithSymbol: vi.fn() }));

import { call } from "@/services/api";
import { isNetworkError } from "@/utils";

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	(window as any).xpos = { csrf_token: "token" };
	fetchMock = vi.fn();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("server that cannot be reached", () => {
	it.each([502, 504])("treats a %i page from the proxy as offline", async (status) => {
		fetchMock.mockResolvedValue(
			new Response("<html><body>Bad Gateway</body></html>", {
				status,
				headers: { "Content-Type": "text/html" },
			}),
		);
		const error = await call("xpos.api.invoices.create_invoice").catch((e) => e);
		expect(isNetworkError(error)).toBe(true);
	});

	it("still reports a server error as a refusal", async () => {
		fetchMock.mockResolvedValue(
			new Response(JSON.stringify({ exc_type: "ValidationError", message: "No stock" }), {
				status: 417,
				headers: { "Content-Type": "application/json" },
			}),
		);
		const error = await call("xpos.api.invoices.create_invoice").catch((e) => e);
		expect(isNetworkError(error)).toBe(false);
		expect(error.excType).toBe("ValidationError");
	});
});
