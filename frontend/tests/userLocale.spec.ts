import { afterEach, describe, expect, it } from "vitest";
import { buildThermalHtml } from "@/services/reportPrint";
import { userLocale } from "@/utils/datetime";

afterEach(() => {
	document.documentElement.lang = "";
	(window as any).xpos = {};
});

describe("userLocale", () => {
	it("follows the language of the page, not the browser", () => {
		document.documentElement.lang = "fr";
		expect(userLocale()).toBe("fr");
	});

	it("leaves the choice to the browser when the page has no language", () => {
		expect(userLocale()).toBeUndefined();
	});
});

describe("buildThermalHtml", () => {
	it("prints the report in the language of the user", () => {
		document.documentElement.lang = "es";
		(window as any).xpos = {
			_messages: { "Total Items": "Total de artículos", "End of Report": "Fin del informe" },
		};
		const html = buildThermalHtml({ title: "Stock", filters: [], values: {}, columns: [], rows: [] });
		expect(html).toContain('<html lang="es">');
		expect(html).toContain("Total de artículos");
		expect(html).toContain("Fin del informe");
	});
});
