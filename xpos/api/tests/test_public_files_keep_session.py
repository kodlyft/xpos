import unittest
from types import SimpleNamespace
from unittest.mock import patch

from frappe.auth import CookieManager

from xpos import pwa


def guest_cookies():
	manager = CookieManager()
	manager.cookies["sid"] = {"value": "Guest"}
	manager.cookies["system_user"] = {"value": "no"}
	manager.to_delete.append("user_image")
	return manager


class TestPublicFilesKeepSession(unittest.TestCase):
	def run_hook(self, path):
		manager = guest_cookies()
		with patch("xpos.pwa.frappe") as mock_frappe:
			mock_frappe.local = SimpleNamespace(cookie_manager=manager)
			pwa.keep_session(response=None, request=SimpleNamespace(path=path))
		return manager

	def test_worker_manifest_and_icons_set_no_cookie(self):
		for path in (
			"/xpos/sw.js",
			"/xpos/sw.js.map",
			"/xpos/workbox-428a458f.js",
			"/xpos/manifest.webmanifest",
			"/xpos/pwa-192x192.svg",
			"/xpos/apple-touch-icon.png",
			"/xpos/favicon.ico",
		):
			with self.subTest(path=path):
				manager = self.run_hook(path)
				self.assertEqual(manager.cookies, {})
				self.assertEqual(manager.to_delete, [])

	def test_pages_and_other_routes_keep_their_cookies(self):
		for path in (
			"/xpos",
			"/xpos/",
			"/xpos/login",
			"/xpos/till/sw.js",
			"/api/method/login",
			"/assets/xpos/sw.js",
			"/xpos/sw.json",
		):
			with self.subTest(path=path):
				manager = self.run_hook(path)
				self.assertIn("sid", manager.cookies)
				self.assertEqual(manager.to_delete, ["user_image"])

	def test_request_without_cookie_manager_is_ignored(self):
		with patch("xpos.pwa.frappe") as mock_frappe:
			mock_frappe.local = SimpleNamespace()
			pwa.keep_session(response=None, request=SimpleNamespace(path="/xpos/sw.js"))
		pwa.keep_session(response=None, request=None)
