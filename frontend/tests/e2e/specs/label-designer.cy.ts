import { realPress } from "../support/realKeys";

const FONT = {
	family: "mono",
	size_pt: 8,
	bold: true,
	align: "left",
	overflow: "shrink",
	max_lines: 1,
	tspl_font: "2",
	tspl_mul: 1,
};

const TEMPLATE = {
	name: "Shelf",
	template_name: "Shelf",
	label_width: 40,
	label_height: 30,
	columns: 1,
	column_gap: 0,
	row_gap: 2,
	left_margin: 0,
	offset_x: 0,
	offset_y: 0,
	output_mode: "HTML",
	html_page_rotation: 0,
	html_media: "Labels with gaps",
	dpi: 203,
	transport: "WebUSB",
	printer_ip: "",
	printer_port: 9100,
	tspl_direction: 1,
	tspl_speed: 4,
	tspl_density: 8,
	price_list: "",
	price_decimals: 0,
	show_currency_symbol: false,
	is_default: true,
	pos_profile: "",
	elements: [
		{
			id: "name",
			type: "text",
			x: 2,
			y: 2,
			w: 20,
			h: 4,
			rotation: 0,
			content: "{{item_name}}",
			font: FONT,
		},
		{ id: "price", type: "text", x: 2, y: 8, w: 20, h: 4, rotation: 0, content: "{{price}}", font: FONT },
		{ id: "box", type: "rect", x: 30, y: 20, w: 8, h: 8, rotation: 0, stroke_mm: 0.3 },
	],
};

function boot() {
	cy.viewport(1600, 1000);
	cy.bootPos({
		path: "/xpos/label-designer",
		skipCustomer: true,
		skipReadyWait: true,
		routes: {
			"xpos.x_pos.api.label_designer.get_label_fields": [
				{ fieldname: "item_name", label: "Item Name", group: "Label" },
			],
			"xpos.x_pos.api.label_designer.get_templates": [TEMPLATE],
			"xpos.x_pos.api.label_designer.get_default_template": "Shelf",
		},
	});
	cy.get("[data-testid='label-element']").should("have.length", 3);
}

function element(id: string) {
	return cy.get(`[data-testid='label-element'][data-id='${id}']`);
}

function selectedIds() {
	return cy
		.get("[data-testid='label-element'][data-selected='true']")
		.then(($els) => [...$els].map((el) => el.getAttribute("data-id")));
}

function release(x = 0, y = 0) {
	cy.window().then((win) => {
		win.dispatchEvent(new win.PointerEvent("pointerup", { clientX: x, clientY: y, pointerId: 1 }));
	});
}

function moveTo(x: number, y: number) {
	cy.window().then((win) => {
		win.dispatchEvent(new win.PointerEvent("pointermove", { clientX: x, clientY: y, pointerId: 1 }));
	});
}

function focusPage() {
	cy.window().then((win) => {
		(win.document.activeElement as HTMLElement | null)?.blur?.();
		win.focus();
	});
}

function zoomLabel() {
	return cy.contains("button", /^\s*\d+%\s*$/);
}

describe("label designer - selecting and deleting", () => {
	beforeEach(boot);

	it("selects one element on click", () => {
		element("name").click();
		selectedIds().should("deep.equal", ["name"]);
	});

	it("adds to the selection with shift click and shows the group panel", () => {
		element("name").click();
		element("price").click({ shiftKey: true });
		selectedIds().should("deep.equal", ["name", "price"]);
		cy.contains("2 elements selected").should("exist");
	});

	it("toggles an element out of the selection with ctrl click", () => {
		element("name").click();
		element("price").click({ ctrlKey: true });
		element("name").click({ ctrlKey: true });
		selectedIds().should("deep.equal", ["price"]);
	});

	it("selects every element a drag box touches", () => {
		cy.get("[data-testid='label-stock']").scrollIntoView();
		cy.get("[data-testid='label-stock']").then(($stock) => {
			const r = $stock[0].getBoundingClientRect();
			const mm = r.width / TEMPLATE.label_width;
			cy.get("[data-testid='label-stock']").trigger("pointerdown", 1 * mm, 1 * mm, {
				button: 0,
				pointerId: 1,
			});
			moveTo(r.left + 25 * mm, r.top + 13 * mm);
			release(r.left + 25 * mm, r.top + 13 * mm);
		});
		selectedIds().should("deep.equal", ["name", "price"]);
	});

	it("deletes every selected element with the Delete key", () => {
		element("name").click();
		element("price").click({ shiftKey: true });
		focusPage();
		realPress("Delete");
		cy.get("[data-testid='label-element']").should("have.length", 1);
		element("box").should("exist");
	});

	it("deletes with Backspace too", () => {
		element("box").click();
		focusPage();
		realPress("Backspace");
		cy.get("[data-testid='label-element']").should("have.length", 2);
	});

	it("deletes from the selection toolbar", () => {
		element("price").click();
		cy.contains("button", "Delete").click();
		cy.get("[data-testid='label-element']").should("have.length", 2);
		element("price").should("not.exist");
	});

	it("selects all with Ctrl+A and brings them back with undo", () => {
		realPress("ctrl+a");
		selectedIds().should("have.length", 3);
		realPress("Delete");
		cy.get("[data-testid='label-element']").should("have.length", 0);
		realPress("ctrl+z");
		cy.get("[data-testid='label-element']").should("have.length", 3);
	});

	it("moves a multi-selection together by the same amount", () => {
		element("name").click();
		element("price").click({ shiftKey: true });
		element("name").then(($name) => {
			const before = $name[0].getBoundingClientRect();
			const startPrice = Cypress.$("[data-id='price']")[0].getBoundingClientRect();
			element("name").trigger("pointerdown", 5, 5, { button: 0, pointerId: 1 });
			moveTo(before.left + 5 + 60, before.top + 5 + 48);
			release(before.left + 5 + 60, before.top + 5 + 48);
			element("name").should(($moved) => {
				const after = $moved[0].getBoundingClientRect();
				const price = Cypress.$("[data-id='price']")[0].getBoundingClientRect();
				expect(after.left - before.left).to.be.greaterThan(40);
				expect(price.left - startPrice.left).to.be.closeTo(after.left - before.left, 1);
				expect(price.top - startPrice.top).to.be.closeTo(after.top - before.top, 1);
			});
		});
		selectedIds().should("deep.equal", ["name", "price"]);
	});
});

describe("label designer - zoom", () => {
	beforeEach(boot);

	it("zooms in and out with Ctrl and the mouse wheel", () => {
		zoomLabel().should("contain", "100%");
		cy.get("[data-testid='label-stock']").trigger("wheel", { deltaY: -200, ctrlKey: true });
		zoomLabel()
			.invoke("text")
			.then((t) => expect(parseInt(t)).to.be.greaterThan(100));
		cy.get("[data-testid='label-stock']").trigger("wheel", { deltaY: 400, ctrlKey: true });
		zoomLabel()
			.invoke("text")
			.then((t) => expect(parseInt(t)).to.be.lessThan(100));
	});

	it("leaves the zoom alone on a plain scroll", () => {
		cy.get("[data-testid='label-stock']").trigger("wheel", { deltaY: -200 });
		zoomLabel().should("contain", "100%");
	});
});
