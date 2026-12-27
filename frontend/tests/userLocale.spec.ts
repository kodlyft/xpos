import { afterEach, describe, expect, it } from "vitest";
import { buildReportPrintHtml } from "@/services/reportPrint";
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

describe("buildReportPrintHtml", () => {
	it("prints column and filter labels in the language of the user", () => {
		document.documentElement.lang = "es";
		(window as any).xpos = {
			_messages: { Item: "Artículo", Warehouse: "Almacén", "End of report": "Fin del informe" },
		};
		const html = buildReportPrintHtml({
			title: "Stock",
			filters: [{ fieldname: "warehouse", label: "Warehouse", type: "link" } as any],
			values: { warehouse: "Main" },
			columns: [{ fieldname: "item", label: "Item", fieldtype: "Data" } as any],
			rows: [{ item: "Tea" }],
			currency: "USD",
		});
		expect(html).toContain('<html lang="es"');
		expect(html).toContain("Artículo");
		expect(html).toContain("Almacén");
		expect(html).toContain("Fin del informe");
	});
});
