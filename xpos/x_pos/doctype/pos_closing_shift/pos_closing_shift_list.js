// Copyright (c) 2026, Ali Raza and contributors
// For license information, please see license.txt

frappe.listview_settings["POS Closing Shift"] = {
	onload(listview) {
		listview.page.add_inner_button(__("Show Unmerged Shifts"), async () => {
			const { message: names } = await frappe.call(
				"xpos.x_pos.doctype.pos_closing_shift.pos_closing_shift.get_unmerged_shifts",
			);
			if (!names.length) {
				frappe.show_alert({
					message: __("Every submitted shift has its POS Invoices merged."),
					indicator: "green",
				});
				return;
			}
			await listview.filter_area.clear(false);
			listview.filter_area.add([["POS Closing Shift", "name", "in", names]]);
		});
	},
};
