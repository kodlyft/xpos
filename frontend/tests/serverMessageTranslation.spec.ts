/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/composables/useToast", () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
	showInfo: vi.fn(),
}));
vi.mock("@/utils", () => ({
	isOnline: () => true,
	isNetworkError: () => false,
}));
vi.mock("@/services/errorLog", () => ({ captureError: vi.fn() }));
vi.mock("@/services/idbService", () => ({ getMeta: vi.fn() }));
vi.mock("@/composables/useCurrency", () => ({ formatWithSymbol: vi.fn() }));

import { call } from "@/services/api";

function jsonResponse(status: number, body: unknown) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

beforeEach(() => {
	(window as any).xpos = {
		csrf_token: "",
		_messages: { "Invalid login credentials": "Credenciales de inicio de sesión no válidas" },
	};
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("server messages", () => {
	it("translates the untranslated message Frappe sends for a wrong password", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				jsonResponse(401, {
					message: "Invalid login credentials",
					exc_type: "AuthenticationError",
				}),
			),
		);

		await expect(call("login", { usr: "cashier", pwd: "wrong" })).rejects.toThrow(
			"Credenciales de inicio de sesión no válidas",
		);
	});

	it("keeps a message that has no translation as it is", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(jsonResponse(417, { message: "Mensaje ya traducido" })),
		);

		await expect(call("xpos.api.anything")).rejects.toThrow("Mensaje ya traducido");
	});
});
