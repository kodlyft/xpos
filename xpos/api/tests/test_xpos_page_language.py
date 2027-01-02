# Copyright (c) 2027, Ali Raza and contributors
# For license information, please see license.txt

import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from xpos.www import xpos as xpos_page


class TestXposPageLanguage(unittest.TestCase):
	def render(self, user, browser_lang, boot_lang):
		def build_boot():
			xpos_page.frappe.local.lang = boot_lang
			return {"lang": boot_lang}

		with (
			patch("xpos.www.xpos.frappe") as mock_frappe,
			patch("xpos.www.xpos.get", side_effect=build_boot),
			patch("xpos.www.xpos.get_csrf_token", return_value="token"),
			patch("xpos.www.xpos.get_messages_for_boot", return_value={}),
		):
			mock_frappe.session.user = user
			mock_frappe.local.lang = browser_lang
			context = SimpleNamespace()
			xpos_page.get_context(context)
			return context, mock_frappe.local.lang

	def test_guest_keeps_browser_language_when_boot_is_built_fresh(self):
		context, lang = self.render("Guest", "es", "en")

		self.assertEqual(context.boot["lang"], "es")
		self.assertEqual(context.lang, "es")
		self.assertEqual(lang, "es")

	def test_guest_with_rtl_browser_language_gets_rtl_layout(self):
		context, _lang = self.render("Guest", "ar", "en")

		self.assertEqual(context.layout_direction, "rtl")

	def test_logged_in_user_gets_their_own_language(self):
		context, _lang = self.render("cashier@example.com", "es", "fr")

		self.assertEqual(context.boot["lang"], "fr")
		self.assertEqual(context.lang, "fr")


class TestXposPageZoom(unittest.TestCase):
	def test_viewport_allows_pinch_zoom(self):
		index = os.path.join(os.path.dirname(__file__), "..", "..", "..", "frontend", "index.html")
		with open(index) as f:
			html = f.read()

		self.assertNotIn("user-scalable=no", html)
		self.assertNotIn("maximum-scale", html)
