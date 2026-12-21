// Copyright (c) 2026, Ali Raza and contributors
// For license information, please see license.txt

frappe.ui.form.on("Gift Card", {
	refresh(frm) {
		const can_adjust = frappe.user.has_role(["Accounts Manager", "System Manager"]);
		if (frm.is_new() || frm.doc.status === "Voided" || !can_adjust) return;
		frm.add_custom_button(__("Adjust Balance"), () => {
			const dialog = new frappe.ui.Dialog({
				title: __("Adjust Balance"),
				fields: [
					{
						fieldname: "journal_entry",
						fieldtype: "Link",
						label: __("Journal Entry"),
						options: "Journal Entry",
						description: __(
							"A submitted entry on the gift card liability account. The balance moves by the same amount.",
						),
						get_query: () => ({ filters: { company: frm.doc.company, docstatus: 1 } }),
						reqd: 1,
					},
					{ fieldname: "remarks", fieldtype: "Small Text", label: __("Remarks") },
				],
				primary_action_label: __("Adjust"),
				primary_action(values) {
					frappe
						.call("xpos.api.gift_cards.adjust_gift_card", {
							gift_card: frm.doc.name,
							...values,
						})
						.then(() => {
							dialog.hide();
							frm.reload_doc();
						});
				},
			});
			dialog.show();
		});
	},
});
