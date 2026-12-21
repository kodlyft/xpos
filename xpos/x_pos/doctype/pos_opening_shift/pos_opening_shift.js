// Copyright (c) 2026, Ali Raza and contributors
// For license information, please see license.txt

frappe.ui.form.on("POS Opening Shift", {
	setup(frm) {
		if (frm.doc.docstatus == 0) {
			frm.trigger("set_posting_date_read_only");
			frm.set_value("period_start_date", frappe.datetime.now_datetime());
			frm.set_value("user", frappe.session.user);
		}
		frm.set_query("user", function (doc) {
			return {
				query: "xpos.x_pos.doctype.pos_closing_shift.closing_processing.data.get_cashiers",
				filters: { parent: doc.pos_profile },
			};
		});
		frm.set_query("pos_profile", function (doc) {
			return {
				filters: { company: doc.company },
			};
		});
	},

	refresh(frm) {
		if (frm.doc.docstatus == 0) {
			if (!frm.doc.posting_date) {
				frm.set_value("posting_date", frappe.datetime.nowdate());
			}
			frm.trigger("set_posting_date_read_only");
		}
		if (frm.doc.docstatus !== 1) return;
		if (frm.doc.pos_closing_shift) {
			frm.add_custom_button(__("View Closing Shift"), () =>
				frappe.set_route("Form", "POS Closing Shift", frm.doc.pos_closing_shift),
			);
		} else if (frm.doc.status === "Open" && frappe.model.can_create("POS Closing Shift")) {
			frm.add_custom_button(__("Create Closing Shift"), () => frm.trigger("create_closing_shift"));
		}
	},

	async create_closing_shift(frm) {
		const { message } = await frappe.call({
			method: "xpos.x_pos.doctype.pos_closing_shift.closing_processing.creation.make_closing_shift_from_opening",
			args: { opening_shift: frm.doc },
			freeze: true,
		});
		const [closing_shift] = frappe.model.sync(message);
		frappe.set_route("Form", "POS Closing Shift", closing_shift.name);
	},

	set_posting_date_read_only(frm) {
		if (frm.doc.docstatus == 0 && frm.doc.set_posting_date) {
			frm.set_df_property("posting_date", "read_only", 0);
		} else {
			frm.set_df_property("posting_date", "read_only", 1);
		}
	},

	set_posting_date(frm) {
		frm.trigger("set_posting_date_read_only");
	},

	pos_profile: (frm) => {
		if (frm.doc.pos_profile) {
			frappe.db.get_doc("POS Profile", frm.doc.pos_profile).then(({ payments }) => {
				if (payments.length) {
					frm.doc.balance_details = [];
					payments.forEach(({ mode_of_payment }) => {
						frm.add_child("balance_details", { mode_of_payment });
					});
					frm.refresh_field("balance_details");
				}
			});
		}
	},
});
