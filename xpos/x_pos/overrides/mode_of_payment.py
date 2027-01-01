import frappe


class XposModeOfPayment:
	"""Leave General gift card liability rows out of ERPNext's Bank/Cash/Receivable account check."""

	def validate_accounts(self):
		rows = list(self.accounts)
		checked = [row for row in rows if not self.is_gift_card_liability(row)]
		if len(checked) == len(rows):
			return super().validate_accounts()
		self.accounts = checked
		try:
			return super().validate_accounts()
		finally:
			self.accounts = rows

	def is_gift_card_liability(self, row) -> bool:
		if self.type != "General" or not row.default_account:
			return False
		account = frappe.get_cached_value(
			"Account",
			row.default_account,
			["company", "root_type", "is_group", "account_type", "disabled"],
			as_dict=True,
		)
		return bool(
			account
			and account.company == row.company
			and account.root_type == "Liability"
			and not account.is_group
			and not account.account_type
			and not account.disabled
		)
