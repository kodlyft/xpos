<template>
	<Dialog :open="open" @update:open="emit('update:open', $event)">
		<DialogScrollContent class="max-w-2xl gap-0 p-0">
			<DialogHeader class="border-b border-border p-6 pe-16 pb-4">
				<DialogTitle class="flex items-center gap-2">
					<CircleHelp class="size-5 text-primary" aria-hidden="true" />
					{{ __("Printer Setup Help") }}
				</DialogTitle>
				<DialogDescription>
					{{ __("How to set up the label printer so every label lands in the right place.") }}
				</DialogDescription>
			</DialogHeader>

			<div class="max-h-[70vh] space-y-4 overflow-y-auto p-6 text-sm text-foreground xpos-scrollbar">
				<section
					v-if="template"
					class="space-y-2 rounded-2xl border border-border bg-surface-raised p-3 shadow-raised"
				>
					<h3 class="text-xs font-semibold text-muted-foreground">
						{{
							__("Numbers for template {0}", [
								template.template_name || __("Untitled template"),
							])
						}}
					</h3>
					<dl class="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
						<div v-for="row in facts" :key="row.label">
							<dt class="text-[0.6875rem] font-medium text-muted-foreground">
								{{ row.label }}
							</dt>
							<dd class="font-mono text-sm font-semibold tabular-nums">{{ row.value }}</dd>
						</div>
					</dl>
				</section>

				<div
					class="flex gap-1 rounded-xl border border-border bg-surface-sunken p-1 shadow-inset"
					role="tablist"
				>
					<button
						v-for="t in tabs"
						:key="t.key"
						type="button"
						role="tab"
						:aria-selected="tab === t.key"
						class="h-9 flex-1 rounded-lg text-sm font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
						:class="
							tab === t.key
								? 'bg-card text-foreground shadow-raised'
								: 'text-muted-foreground hover:text-foreground'
						"
						@click="tab = t.key"
					>
						{{ t.label }}
					</button>
				</div>

				<template v-if="tab === 'html'">
					<p class="text-muted-foreground">
						{{
							__(
								"HTML output prints through the normal printer driver. The browser sends one page per row of labels, so the driver paper size must match that row exactly.",
							)
						}}
					</p>
					<Step :n="1" :title="__('Create the paper size in the driver')">
						<p>
							{{
								__(
									"Windows: Settings, Bluetooth and devices, Printers and scanners, pick the label printer, then Printing preferences (not Printer properties).",
								)
							}}
						</p>
						<p>
							{{
								__(
									"Find Page Setup, Stock or Paper Size and add a new custom size. Seagull (BarTender) drivers: Page Setup, Stock, New. TSC, Xprinter and Gprinter drivers: Paper Size, User Defined or Custom.",
								)
							}}
						</p>
						<p v-if="template">
							{{ __("Name it, for example") }}
							<code class="rounded bg-surface-sunken px-1 font-mono">{{ sizeName }}</code
							>, {{ __("width") }} <b class="font-mono">{{ paper.width }} mm</b>,
							{{ __("height") }} <b class="font-mono">{{ paper.height }} mm</b>,
							{{ __("portrait") }}.
						</p>
					</Step>
					<Step :n="2" :title="__('Match the media type')">
						<p v-if="!template || template.html_media !== 'Continuous'">
							{{
								__(
									"Set media to Labels with gaps (also called Gap, Web or Notch) with a gap of {0} mm. The printer then feeds to the next gap after each row, so rows never drift.",
									[gapText],
								)
							}}
						</p>
						<p v-else>
							{{
								__(
									"Set media to Continuous. The page already includes the row gap, so the paper moves one label pitch per row.",
								)
							}}
						</p>
						<p>
							{{
								__(
									"Run the printer's gap calibration once per roll: hold the feed button until it feeds a few labels, or use Calibrate in the driver tools.",
								)
							}}
						</p>
					</Step>
					<Step :n="3" :title="__('Print from the browser with the right settings')">
						<p>{{ __("In the browser print dialog, open More settings and set:") }}</p>
						<ul class="list-disc space-y-0.5 ps-5">
							<li>
								{{ __("Printer: the label printer") }}
							</li>
							<li>
								{{ __("Paper size: the size you created") }}
								<span v-if="template" class="font-mono">({{ sizeName }})</span>
							</li>
							<li>{{ __("Margins: None") }}</li>
							<li>{{ __("Scale: Default or 100%, never Fit to page") }}</li>
							<li>{{ __("Headers and footers: off") }}</li>
						</ul>
						<p class="text-muted-foreground">
							{{
								__(
									"Chrome and Edge remember these for the printer, so this is needed only once.",
								)
							}}
						</p>
					</Step>
					<Step :n="4" :title="__('Calibrate')">
						<p>
							{{
								__(
									"Print the calibration strip. Each label gets a box and a crosshair. Then adjust the template:",
								)
							}}
						</p>
						<ul class="list-disc space-y-0.5 ps-5">
							<li>
								{{ __("Every label off by the same amount: Shift Right or Shift Down.") }}
							</li>
							<li>
								{{ __("The offset grows column by column: fix Column Gap or Label Width.") }}
							</li>
							<li>{{ __("First column cut off: increase Left Margin.") }}</li>
							<li>
								{{
									__(
										"Labels printed sideways or skipping: set Page Rotation to 90 or 270 and create the paper size again with width and height swapped.",
									)
								}}
							</li>
						</ul>
					</Step>
					<p
						class="rounded-xl border border-border bg-surface-sunken px-3 py-2 text-xs text-muted-foreground"
					>
						{{
							__(
								"macOS: System Settings, Printers, or the print dialog Paper Size, Manage Custom Sizes. Linux (CUPS): Printer settings, Page Size, Custom.",
							)
						}}
					</p>
				</template>

				<template v-else>
					<p class="text-muted-foreground">
						{{
							__(
								"TSPL output sends printer commands directly, bypassing the driver. The label size and gap are sent with every job, so no paper size has to be created.",
							)
						}}
					</p>
					<Step :n="1" :title="__('Connect the printer')">
						<p>
							<b>{{ __("USB (WebUSB)") }}:</b>
							{{
								__(
									"Chrome or Edge only. On Windows, switch the printer's driver to WinUSB with Zadig, then press Choose USB Printer once. The Windows print queue for that printer stops working while it is on WinUSB.",
								)
							}}
						</p>
						<p>
							<b>{{ __("Network") }}:</b>
							{{
								__(
									"Give the printer a fixed IP address and enter it with port 9100. The server sends the job, so the server must be able to reach the printer.",
								)
							}}
						</p>
					</Step>
					<Step :n="2" :title="__('Check resolution and gap')">
						<p>
							{{
								__(
									"Set Resolution to the printer's dpi (203 or 300 on most label printers) and Row Gap to the real gap between labels, measured with a ruler.",
								)
							}}
						</p>
					</Step>
					<Step :n="3" :title="__('Calibrate')">
						<p>
							{{
								__(
									"Run the printer's gap calibration, print the calibration strip, then adjust Shift Right, Shift Down, Left Margin and Column Gap until every box sits inside its label.",
								)
							}}
						</p>
						<p class="text-muted-foreground">
							{{
								__(
									"The built-in printer fonts are Latin only. Use HTML output for Urdu, Arabic and other scripts.",
								)
							}}
						</p>
					</Step>
				</template>
			</div>
		</DialogScrollContent>
	</Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CircleHelp } from "lucide-vue-next";
import Step from "@/components/labels/HelpStep.vue";
import {
	Dialog,
	DialogDescription,
	DialogHeader,
	DialogScrollContent,
	DialogTitle,
} from "@/components/ui/dialog";
import { __ } from "@/lib/translate";
import { round, rollWidth } from "@/services/labels/geometry";
import { driverPaperSize } from "@/services/labels/renderLabel";
import type { LabelTemplate } from "@/services/labels/types";

const props = defineProps<{
	open: boolean;
	template: LabelTemplate | null;
}>();

const emit = defineEmits<{
	(e: "update:open", value: boolean): void;
}>();

type HelpTab = "html" | "tspl";

const tabs: { key: HelpTab; label: string }[] = [
	{ key: "html", label: __("HTML (printer driver)") },
	{ key: "tspl", label: __("TSPL (direct)") },
];
const tab = ref<HelpTab>("html");

watch(
	() => props.open,
	(open) => {
		if (open) tab.value = props.template?.output_mode === "TSPL" ? "tspl" : "html";
	},
);

const paper = computed(() => {
	if (!props.template) return { width: 0, height: 0 };
	const p = driverPaperSize(props.template);
	return { width: round(p.width, 2), height: round(p.height, 2) };
});

const sizeName = computed(() => `XPOS ${paper.value.width}x${paper.value.height}`);
const gapText = computed(() => String(props.template?.row_gap ?? 0));

const facts = computed(() => {
	const t = props.template;
	if (!t) return [];
	return [
		{ label: __("Label"), value: `${t.label_width} x ${t.label_height} mm` },
		{ label: __("Labels across"), value: String(t.columns) },
		{ label: __("Row width"), value: `${round(rollWidth(t), 2)} mm` },
		{ label: __("Driver paper size"), value: `${paper.value.width} x ${paper.value.height} mm` },
		{
			label: __("Media"),
			value: t.html_media === "Continuous" ? __("Continuous") : `${__("Gaps")}, ${t.row_gap} mm`,
		},
		{ label: __("Resolution"), value: `${t.dpi} dpi` },
	];
});
</script>
