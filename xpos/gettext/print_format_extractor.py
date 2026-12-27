import json
from io import BytesIO

from frappe.gettext.extractors.html_template import extract as extract_html


def extract(fileobj, *args, **kwargs):
	"""Extract the messages of the Jinja template stored in a Print Format JSON file."""
	html = json.load(fileobj).get("html") or ""
	yield from extract_html(BytesIO(html.encode("utf-8")), *args, **kwargs)
