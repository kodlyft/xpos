# Barcode Label Designer & Template Printing

X POS prints shelf and product barcode labels from **saved label templates**. A template is designed once in the **Label Designer**, a drag-and-drop canvas measured in millimetres. It holds:

- what to print: item fields, the price and the barcode
- where each element goes: position and size
- how text looks: font, size, alignment and what happens when it doesn't fit
- the label stock: label size, labels across, gaps and margins
- the printer: HTML or TSPL output, resolution and connection

When printing, the user picks a template in the **Barcode Printer**, adds items and quantities, and clicks **Print Labels**. Nothing else has to be set up each time.

This document describes how it works in X POS v3. It was ported from the xpos-cpos (`version-16`) designer; the differences are listed in section 9.

---

## 1. Why it was rebuilt

The old Barcode Printer (`BarcodePrintView.vue` before this change) had every setting on screen. Its labels came out misaligned on 3-across thermal rolls:

| Symptom (field photos) | Root cause in the old code | Fix in the new design |
|---|---|---|
| Content printed **rotated 90°** on every ~4th label, straddling label gaps | `@page { size: W H }` was sent with W > H. Chrome then marks the page *landscape*, and many label printer drivers rotate landscape pages. The driver paper size also didn't match. | The template defines the exact row size, and the Barcode Printer shows the **paper size to set in the driver**. An optional **HTML Page Rotation** (90/270) sends a portrait page with the content turned. **TSPL output** bypasses the driver entirely. |
| Each column and row **drifted** by a different amount | The labels were in a flex row with `justify-content:center`, padding and centring, with no liner margin, no row gap and no calibration offset. | Every label is placed **absolutely in mm** at `left_margin + col × (width + column_gap) + offset_x`, and every element absolutely inside it. A calibration strip prints a box per column for tuning offsets. |
| Name cut off with "…" | `white-space:nowrap; text-overflow:ellipsis` | Per element **overflow**: shrink to fit (default), wrap, ellipsis or clip. |
| **Price 0.00** | The price was read only from the POS Profile / Selling Settings price list. | A fallback chain is used (see §6). |
| CODE128 printed instead of EAN-13 | A single global barcode type was used. | **Auto** symbology per element: the item's own barcode type, else a guess from the digits. A wrong check digit falls back to CODE128 and shows a warning. |
| Occasional **double print** / window closed mid-print | `window.print()` was called in `onload` **and** again in a 3 s timeout. | Printing uses one hidden iframe and one `print()` call (`printHtml` in `usePrintInvoice.ts`). |

---

## 2. User workflow

1. **Design**: open **Label Designer** (sidebar → Tools, `/label-designer`, or "Edit in Designer" in the Barcode Printer).
   - Set the label stock: label width and height, labels across, column gap, row gap and left margin.
   - Add elements:
     - **Field**: text bound to `{{item_name}}`.
     - **Text**: static text mixed with fields, e.g. `Price: {{price}}`.
     - **Barcode**.
     - **QR**.
     - **Line**.
     - **Box**.
   - Drag to move and drag the handles to resize, or type exact X/Y/W/H in mm.
   - Pick a preview item to see real values and real barcodes.
   - **Save**, or **Save As** to make a copy. Tick **Default template** or **Default for POS Profile**.
2. **Calibrate** (once per printer and roll):
   - Click **Calibrate** to print one row with an outlined box, a crosshair and `C1…Cn` on each label.
   - Adjust **Left Margin**, **Column Gap**, **Shift Right** and **Shift Down** until every box sits inside its label.
   - Save.
3. **Print**: open **Barcode Printer** and choose the template; the last one used is remembered.
   - Search for items and add them, choosing the barcode and the number of labels for each.
   - Click **Print Labels**.

---

## 3. Data model

### DocType `XPOS Label Template`
Path: `xpos/x_pos/doctype/xpos_label_template/`. Named by `template_name`.

| Group | Field | Type | Notes |
|---|---|---|---|
| Identity | `template_name` | Data, unique | The document name |
| | `is_default` | Check | Only one. Saving a new default clears the others (`on_update`). |
| | `pos_profile` | Link POS Profile | Default for one profile. Only one template per profile. |
| | `disabled` | Check | Hidden from the printer |
| Label stock | `label_width`, `label_height` | Float mm | ≥ 5 |
| | `columns` | Int | Labels across, 1–6 |
| | `column_gap` | Float mm | Liner between labels in a row |
| | `row_gap` | Float mm | Liner between rows (TSPL `GAP`) |
| | `left_margin` | Float mm | Liner left of the first column |
| | `offset_x`, `offset_y` | Float mm | Calibration shift. May be negative. |
| Printer | `output_mode` | Select `HTML` / `TSPL` | |
| | `html_page_rotation` | Select `0`/`90`/`270` | HTML only (see §5.1) |
| | `html_media` | Select `Labels with gaps` / `Continuous` | HTML only: page height and the driver media type to match (see §5.1) |
| | `dpi` | Select `203`/`300`/`600` | Bar widths and TSPL coordinates are snapped to printer dots |
| | `transport` | Select `Network` / `WebUSB` | TSPL only |
| | `printer_ip`, `printer_port` | Data, Int (9100) | Network. Validated as an IP address or host name. |
| | `tspl_direction`, `tspl_speed`, `tspl_density` | Select / Int | TSPL `DIRECTION`, `SPEED`, `DENSITY` |
| Data | `price_list` | Link Price List | Optional override |
| | `price_decimals` | Int 0–6 | e.g. 0 prints `280` |
| | `show_currency_symbol` | Check | |
| Layout | `layout_json` | JSON | The element list (below). It is normalised and validated on save. |

Permissions: System Manager, Stock Manager and Item Manager can create, edit and delete. Stock User, Sales User and Accounts User can read, which is enough to print. Saving from the designer without write permission shows the server's permission error.

Seed: the patch `xpos.patches.v3.create_default_label_template` creates **"Retail 3-up EAN-13"** when no template exists. It is 32 × 25 mm, 3 across, with 2 mm gaps, 1 mm margin and HTML output. It contains:
- `{{item_name}}`
- `Price: {{price}}` (0 decimals)
- an auto/EAN-13 barcode

### Element schema (`layout_json`)
All numbers are **mm from the top-left of one label**. Normalisation lives in `xpos/x_pos/api/label_layout.py::normalize_element`. Its TypeScript mirror is `frontend/src/services/labels/types.ts`.

```json
[
  {
    "id": "name", "type": "text",
    "x": 1.5, "y": 1.2, "w": 29, "h": 3.4, "rotation": 0,
    "content": "{{item_name}}",
    "font": {
      "family": "mono",          // mono | sans                  (HTML output)
      "size_pt": 8.5,            //                               (HTML output)
      "bold": true,              //                               (HTML output)
      "align": "left",           // left | center | right
      "overflow": "shrink",      // shrink | wrap | clip | ellipsis
      "max_lines": 1,            // used by wrap
      "tspl_font": "2",          // built-in font 1-5            (TSPL output)
      "tspl_mul": 1              // font multiplier 1-10         (TSPL output)
    }
  },
  {
    "id": "barcode", "type": "barcode",
    "x": 1.5, "y": 8.8, "w": 29, "h": 14.7, "rotation": 0,
    "barcode": {
      "symbology": "auto",       // auto | code128 | ean13 | ean8 | upca | code39 | itf
      "source": "{{barcode}}",   // any placeholder(s) or static text
      "show_text": true,         // human-readable digits under the bars
      "text_size_pt": 8,
      "narrow_dots": 0,          // narrow bar width in printer dots; 0 = widest that fits
      "align": "left"
    }
  },
  { "id": "qr",   "type": "qr",   "x": 18, "y": 1, "w": 12, "h": 12, "content": "{{item_code}}" },
  { "id": "rule", "type": "line", "x": 1,  "y": 8, "w": 30, "h": 0.3 },
  { "id": "box",  "type": "rect", "x": 0.5,"y": 0.5,"w": 31,"h": 24, "stroke_mm": 0.3 }
]
```

Validation rules, raised when the template is saved:
- The type must be one of `text`, `barcode`, `qr`, `line`, `rect`.
- `w`, `h` must be > 0.
- The element must lie inside the label, with a 0.05 mm tolerance.
- The rotation must be 0, 90, 180 or 270.
- Duplicate ids are regenerated.
- Placeholders must be on the whitelist (§6).

**Rotation**: `x/y/w/h` always describe the box as it appears on the label. Content runs along the box from its start corner:

| rotation | start corner |
|---|---|
| 0 | top-left |
| 90 | top-right (text runs downward) |
| 180 | bottom-right |
| 270 | bottom-left |

This mapping is implemented in `tspl.place()` and `renderLabel.elementTransform()`, and the two must match.

**Lines and boxes**: a *line* is a filled bar of `w × h` (`h` is its thickness). A *box* is an outline with `stroke_mm`.

---

## 4. Geometry

```
roll_width   = left_margin + columns × label_width + (columns − 1) × column_gap
column_x(c)  = left_margin + c × (label_width + column_gap) + offset_x
column_y     = offset_y
mm → dots    = round(mm × dpi / 25.4)
```

One **printed page = one row across the roll**. Copies are laid out left to right. The last row may be short, leaving its remaining columns blank.

Implementations (keep them identical):
- Python: `label_layout.roll_width`, `label_layout.column_origin`, `tspl.mm_to_dots`
- TS: `services/labels/geometry.ts`: `rollWidth`, `columnOrigin`, `mmToDots`, `chunkRows`

---

## 5. Output paths

```
            ┌─────────────────────────────┐
 Designer ─▶│ XPOS Label Template (JSON)  │◀─ Barcode Printer (template + items + qty)
            └──────────────┬──────────────┘
                           │
          ┌────────────────┴─────────────────┐
     output_mode = HTML                 output_mode = TSPL
          │                                  │
 get_label_data (server)            build_tspl (server: compile_tspl)
  values + exact-size barcode SVGs           │
          │                          ┌───────┴───────┐
 buildPrintHtml (browser)        Network         WebUSB
  1 page per row,                (server →       (browser →
  absolute mm SVG labels         IP:9100)        USB bulk OUT)
          │
 printHtml (hidden iframe, single print())
```

### 5.1 HTML output (any printer, through the driver)
- **Server** `get_label_data(template, items, pos_profile)` returns, per item:
  - `values`: the resolved placeholders.
  - `images[element_id]`: for each barcode element, an SVG drawn at its **exact printed size** by `generate_fitted_barcode`. Every bar is a whole number of printer dots, so thin bars don't merge on a 203 dpi head. EAN-13/EAN-8 get extended guard bars with the digits grouped (`9 999999 900105`). QR elements get an SVG QR.
- **Browser** `buildPrintHtml(template, copies)` in `services/labels/renderLabel.ts`:
  - `@page { size: <row width>mm <page height>mm; margin: 0 }`. Page height is the label height with **Labels with gaps**, or label height + row gap with **Continuous** (`pageHeight()`).
  - Each `.page` is one row. Each label is an `<svg>` with a mm `viewBox`, placed with `position:absolute; left/top` in mm.
  - Text is fitted in the browser with `canvas.measureText` (shrink, wrap or ellipsis).
- The **designer canvas uses the same renderer** (`renderLabelInner`), so the preview matches the print.
- **Driver setup**: set the printer driver's paper size to exactly the size shown under the template (row width × page height). Use 0 margins and 100% scale (no "fit to page"). Also set the driver's **media type** to match `html_media`:
  - **Labels with gaps** (recommended): driver media = "Labels with gaps" (or "Gap/Notch"), gap = Row Gap. After every page the printer feeds to the next gap, so each row re-aligns on its own label.
  - **Continuous**: driver media = "Continuous". The page includes the liner gap, so each page advances exactly one label pitch. Nothing re-aligns, so a pitch error of 0.2 mm becomes 2 mm after 10 rows.
  - **Why this matters**: the browser only sends pages. In HTML mode the Row Gap in the template does not move the paper; the driver does. If the driver is set to continuous media with a page one label tall, every row is fed `row_gap` mm short and the content creeps down the labels row after row. This is the "first row fine, later rows lower" pattern. TSPL output does not have this problem because it sends `GAP` and the printer's sensor finds every gap. If labels come out sideways, set **HTML Page Rotation** to 90 or 270. The page is then sent as `label height × row width` and the content is turned with a CSS transform to match the driver's rotation.

### 5.2 TSPL output (TSC, Xprinter, Gprinter, HPRT…)
Compiled on the server by `xpos/x_pos/api/tspl.py::compile_tspl`:

```
SIZE <row width> mm,<label height> mm
GAP <row_gap> mm,0 mm
DIRECTION <0|1>,0
REFERENCE 0,0
SPEED <n>
DENSITY <0-15>
CODEPAGE 1252
SET TEAR ON
CLS                                    ← once per row
TEXT x,y,"font",rot,xmul,ymul,"text"   ← per text line
BARCODE x,y,"EAN13",h,2,rot,n,w,"999999990010"
QRCODE x,y,M,cell,A,rot,"data"
BAR x,y,w,h                            ← line
BOX x,y,x2,y2,t                        ← box
PRINT 1,1                              ← once per row
```

- Coordinates are in dots: `column origin + element position`, with negative values clamped to 0.
- **Text** uses the printer's built-in bitmap fonts, which produces the crisp look in the reference photo. Cell sizes in dots (width × height):

  | Font | 203 dpi | 300 dpi |
  |---|---|---|
  | 1 | 8 × 12 | 12 × 20 |
  | 2 | 12 × 20 | 16 × 28 |
  | 3 | 16 × 24 | 24 × 32 |
  | 4 | 24 × 32 | 32 × 48 |
  | 5 | 32 × 48 | 48 × 64 |

  At 600 dpi the 300 dpi table is doubled. Fitting is done in whole character cells:
  - **shrink** steps the multiplier down, then the font, until the text fits, and cuts it only at font 1×1.
  - **wrap** wraps by words, limited by `max_lines` and by how many lines fit the box.
  - **ellipsis** cuts and adds `..`.
  - **center** and **right** alignment are computed from the cell width.

  The designer previews exactly this. `services/labels/tsplLayout.ts` mirrors `tspl.layout_text`.
- **Barcodes**: the symbology is picked as in §5.1, and the printer adds the check digit, so EAN-13 is sent as 12 digits, EAN-8 as 7 and UPC-A as 11. The narrow bar width is `narrow_dots`, or the widest whole-dot width that fits. CODE39 is sent as narrow/wide 1:3 and ITF (`"25"`) as 2:5, matching python-barcode's module units.
- **Escaping**: `"` becomes `\["]`. Text is encoded as cp1252. Characters the printer fonts cannot show become `?`, and the job returns a warning suggesting HTML output for Urdu, Arabic and other non-Latin names.
- **Calibration** prints a box, a crosshair and `C1…Cn` for each column of one row.

### 5.3 TSPL transports
| Transport | How | Setup | Notes |
|---|---|---|---|
| **Network** | `send_to_network_printer` opens a TCP socket **from the Frappe server** to `printer_ip:printer_port` (9100) and sends the bytes, with an 8 s timeout. | Give the printer a fixed IP. The server must be able to reach it, so this suits on-premises servers or a VPN. | **SSRF guard:** only a *saved* template is accepted and the address comes from the template, which only managers can edit. The client cannot pass an address. |
| **WebUSB** | `navigator.usb` (Chrome/Edge): pick the device once (remembered by vendor/product id), claim the interface with a bulk OUT endpoint (printer class 7 preferred) and send in 16 KB chunks. | On Windows, replace the printer's driver with **WinUSB** using Zadig. Needs HTTPS or localhost. | No extra software, but the Windows print queue for that printer stops working while it is on WinUSB. |

---

## 6. Values and placeholders

Placeholders are written as `{{fieldname}}` and can be mixed with text, e.g. `Price: {{price}}`. An unknown placeholder renders as empty.

**Computed values**: `item_code`, `item_name`, `barcode`, `barcode_type`, `price` (formatted), `price_raw`, `currency`, `currency_symbol`, `uom`, `print_date`.

**Linked records**: for an Item **Link** field, `{{link_field.fieldname}}` prints a field of the record it points to, because the Item only stores the linked record's ID. Examples: `{{item_group.item_group_name}}`, `{{brand.description}}`, `{{item_group.name}}` (the ID itself). One level only. In the designer, pick the link field under **Linked record…**, then the field (`get_link_fields`). The same label-safe rules apply to the linked DocType's fields (plain value types, permlevel 0, not virtual, not blocked). The printing user needs read permission on the linked DocType, otherwise the value prints blank. Lookups are cached per print job, so 500 labels of one item group cost one query.

**Item fields**: any `Item` field, standard or custom, of type Data, Select, Link, Currency, Float, Int, Small Text, Date or Check, so custom fields such as `local_item_name`, `brand` and `item_group` appear automatically. Fields with permlevel > 0 and virtual fields are excluded. The list comes from `get_label_fields()`. **Blocked** fields include `valuation_rate`, `last_purchase_rate`, `opening_stock`, `safety_stock` and others. Saving a template that uses one fails.

**Barcode chosen**: the barcode picked in the Barcode Printer row, else the item's first `Item Barcode`, else the item code. The barcode row's UOM is used for the price.

**Price fallback** (`label_designer.resolve_price`). The first match wins. Customer-specific prices and prices outside their validity dates are ignored. A price in the label's UOM is preferred, then one with a blank UOM.
1. The template's `price_list`
2. The POS Profile's `selling_price_list`
3. Selling Settings `selling_price_list`
4. Any enabled selling price list
5. `Item.standard_rate`

The price is formatted with `fmt_money(price, precision=price_decimals, currency=symbol if show_currency_symbol)`. The old `get_item_barcode_labels` API now uses the same lookup.

---

## 7. API reference (`xpos.x_pos.api.label_designer`)

| Method | Args | Returns |
|---|---|---|
| `get_label_fields` | – | `[{fieldname, label, group: "Label"|"Item", link_doctype?}]` (`link_doctype` set on Item Link fields) |
| `get_link_fields` | `link_field` (an Item Link field, e.g. `item_group`) | `[{fieldname: "item_group.item_group_name", label, group: "Item Group"}]` |
| `get_templates` | – | Enabled templates, normalised (`template_dict`), default first |
| `get_default_template` | `pos_profile?` | The template name for the profile, else the global default |
| `get_label_data` | `template` (name **or** template JSON for unsaved previews), `items` (JSON `[{item_code, barcode?, barcode_type?, qty}]`), `pos_profile?` | `{template, labels: [{item_code, qty, values, images: {el_id: {uri, width, height, symbology, offset}}}], warnings}` |
| `build_tspl` | `template`, `items`, `pos_profile?`, `calibration?` | `{tspl, data (base64 cp1252 bytes), labels, warnings}` |
| `send_to_network_printer` (POST) | `template` (saved name only), `items`, `pos_profile?`, `calibration?` | `{labels, warnings}` |

At most 5000 labels can be printed per request. Templates are saved with standard `frappe.client.insert` / `set_value` / `delete`.

Example:
```json
// get_label_data(template="Retail 3-up EAN-13", items='[{"item_code":"BATH-001","qty":6}]')
{
  "labels": [{
    "item_code": "BATH-001", "qty": 6,
    "values": {"item_name": "Bathroom Essentials $1", "price": "280", "barcode": "9999999900105", "...": "..."},
    "images": {"barcode": {"uri": "data:image/svg+xml;base64,...", "width": 25.5, "height": 14.7,
                            "symbology": "ean13", "offset": 0}}
  }],
  "warnings": []
}
```

---

## 8. File map

| Area | File |
|---|---|
| DocType | `xpos/x_pos/doctype/xpos_label_template/xpos_label_template.{json,py}` |
| Layout model, validation, geometry | `xpos/x_pos/api/label_layout.py` |
| Data API, price lookup, network send | `xpos/x_pos/api/label_designer.py` |
| TSPL compiler | `xpos/x_pos/api/tspl.py` |
| Barcode SVG and module encoding (reused) | `xpos/x_pos/api/barcode_generator.py` (`generate_fitted_barcode`, `_encode_modules`, `generate_qrcode`, `search_items_for_barcode`) |
| Seed template | `xpos/patches/v3/create_default_label_template.py` |
| TS model, geometry, TSPL text mirror | `frontend/src/services/labels/{types,geometry,tsplLayout}.ts` |
| Renderer (canvas and print) | `frontend/src/services/labels/renderLabel.ts` |
| API client and transports | `frontend/src/services/labels/{api,transports}.ts` |
| Designer UI | `frontend/src/views/LabelDesignerView.vue`, `frontend/src/components/labels/{LabelCanvas,ElementProperties,TemplateSettings}.vue` |
| Printer UI | `frontend/src/views/BarcodePrintView.vue` |
| Navigation | `router/routes.ts` (`/label-designer`), `Sidebar.vue`, `MenuBar.vue`, `CommandSearch.vue` |
| Tests | `xpos/api/tests/test_label_designer.py`, `xpos/x_pos/doctype/xpos_label_template/test_xpos_label_template.py`, `frontend/tests/labelDesigner.spec.ts` |

### Designer interactions
- Drag an element to move it. Eight handles resize it (single selection). The grid snaps to 0, 0.1, 0.5 or 1 mm.
- Multi-select: Shift or Ctrl click on the canvas or in the Elements list, drag a box on the label, or Ctrl+A. Dragging any selected element moves the whole group, kept inside the label.
- With two or more selected, the selection bar and the right panel offer align left, center, right, top, middle and bottom, plus Duplicate and Delete.
- Arrow keys nudge the selection by 0.1 mm, or 1 mm with Shift.
- Del or Backspace deletes the selection, Ctrl+D duplicates, Ctrl+Z / Ctrl+Y undo and redo (100 steps), Ctrl+S saves and Esc deselects. The designer listens in the window capture phase and stops these keys, so the POS's global shortcuts (which bind Delete) do not swallow them.
- Ctrl + mouse wheel (or trackpad pinch) zooms the canvas around the cursor; click the percentage to reset.
- The **Printed row** strip shows every column with the liner, margins, gaps and calibration offsets applied.
- **Test Print** prints one row of the preview item. **Calibrate** prints the calibration strip. An unsaved template is sent whole for test prints, except to a network printer, which needs a saved template.

---

## 9. Differences from xpos-cpos

- **QZ Tray is not available.** v3 removed `xpos.x_pos.api.qz` (see `test_endpoint_exposure.py`), so TSPL goes over WebUSB or the network only, and the `printer_name` field is gone.
- **Item permission**: `get_label_data` / `build_tspl` check read permission on each Item.
- **UI**: the designer and printer use the v3 design system (PageHeader, Select, surface tokens). The Barcode Printer keeps the v3 layout, with the template picker and preview in place of the old barcode type and label size settings.
- **Designer**: multi-select, group move, align, visible Delete, and Ctrl+wheel zoom were added. Keyboard shortcuts take precedence over the POS's global shortcuts while the designer is open.
- **Tests**: Cypress `tests/e2e/specs/label-designer.cy.ts` drives selection, delete and zoom in a real browser.

---

## 10. Troubleshooting

| Problem | Check |
|---|---|
| Labels sideways or skipping labels (HTML) | Set the driver paper size to the size shown under the template. Set **Page Rotation** to 90 or 270. Make sure the print dialog scale is 100% with margins None. Or switch to TSPL. |
| First row fine, each later row lower on its label (HTML) | The driver media type does not match the template. Set the driver to **Labels with gaps** with gap = Row Gap (template Paper Feed = Labels with gaps), or set both to **Continuous**. Measure Label Height and Row Gap with a ruler: label top to next label top = height + gap. Run the printer's gap calibration. Or switch to TSPL. |
| Every label shifted the same amount | Adjust **Shift Right** / **Shift Down**. |
| Shift grows column by column | Measure the real label pitch, then fix the **Column Gap** or **Label Width**. |
| First column clipped | Increase the **Left Margin**. |
| Labels creep vertically (TSPL) | Check the **Row Gap** against the real liner gap, then run the printer's gap calibration (feed button or `AUTODETECT`). |
| Price 0 | Check the fallback chain in §6: is there an Item Price in any enabled selling list, or a standard rate? |
| Barcode printed as CODE128 | The value fails the EAN/UPC check digit. A warning shows the value. |
| `?` in names (TSPL) | The built-in printer fonts are Latin only. Use HTML output for those templates. |
| Network printer not reachable | The server, not the POS PC, connects to the printer. Check routing and firewall to `IP:9100`. |
