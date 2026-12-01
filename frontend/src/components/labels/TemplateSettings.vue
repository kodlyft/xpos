<template>
	<div class="space-y-4">
		<section class="space-y-2">
			<label class="block space-y-1">
				<span :class="labelClass">{{ __("Template Name") }}</span>
				<input
					type="text"
					:value="template.template_name"
					:class="inputClass"
					:placeholder="__('e.g. Retail 3-up EAN-13')"
					@input="set('template_name', ($event.target as HTMLInputElement).value)"
				/>
			</label>
			<label class="flex cursor-pointer items-center gap-2 text-sm">
				<Checkbox
					:checked="template.is_default"
					@update:checked="set('is_default', Boolean($event))"
				/>
				<span class="select-none">{{ __("Default template") }}</span>
			</label>
			<label v-if="posProfile" class="flex cursor-pointer items-center gap-2 text-sm">
				<Checkbox
					:checked="template.pos_profile === posProfile"
					@update:checked="set('pos_profile', $event ? posProfile : '')"
				/>
				<span class="select-none">{{ __("Default for POS Profile {0}", [posProfile]) }}</span>
			</label>
		</section>

		<section class="space-y-2">
			<h4 :class="headingClass">{{ __("Label Stock (mm)") }}</h4>
			<div class="grid grid-cols-2 gap-2">
				<label v-for="f in stockFields" :key="f.key" class="space-y-1" :title="f.help">
					<span :class="labelClass">{{ f.label }}</span>
					<NumberInput
						:model-value="template[f.key]"
						:min="f.min"
						:max="f.max"
						:step="f.step"
						:precision="f.precision"
						:allow-decimal="f.precision > 0"
						size="compact"
						@change="setNumber(f.key, $event)"
					/>
				</label>
			</div>
			<p :class="hintClass">
				{{ __("Row width") }}: <span class="font-mono tabular-nums">{{ rowWidth }} mm</span>
			</p>
		</section>

		<section class="space-y-2">
			<h4 :class="headingClass">{{ __("Calibration") }}</h4>
			<div class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Shift Right (mm)") }}</span>
					<NumberInput
						:model-value="template.offset_x"
						:min="-20"
						:max="20"
						:step="0.1"
						:precision="2"
						size="compact"
						@change="setNumber('offset_x', $event)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Shift Down (mm)") }}</span>
					<NumberInput
						:model-value="template.offset_y"
						:min="-20"
						:max="20"
						:step="0.1"
						:precision="2"
						size="compact"
						@change="setNumber('offset_y', $event)"
					/>
				</label>
			</div>
			<p :class="hintClass">
				{{ __("Print a calibration strip, then shift until every box sits inside its label.") }}
			</p>
		</section>

		<section class="space-y-2">
			<h4 :class="headingClass">{{ __("Printer") }}</h4>
			<div class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Output") }}</span>
					<Select
						:model-value="template.output_mode"
						:items="outputOptions"
						:aria-label="__('Output')"
						:class="selectClass"
						@update:model-value="set('output_mode', $event as OutputMode)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Resolution") }}</span>
					<Select
						:model-value="String(template.dpi)"
						:items="dpiOptions"
						:aria-label="__('Resolution')"
						:class="selectClass"
						@update:model-value="set('dpi', Number($event))"
					/>
				</label>
			</div>

			<template v-if="template.output_mode === 'HTML'">
				<label class="block space-y-1">
					<span :class="labelClass">{{ __("Page Rotation") }}</span>
					<Select
						:model-value="String(template.html_page_rotation)"
						:items="rotationOptions"
						:aria-label="__('Page Rotation')"
						:class="selectClass"
						@update:model-value="set('html_page_rotation', Number($event) as 0 | 90 | 270)"
					/>
				</label>
				<label class="block space-y-1">
					<span :class="labelClass">{{ __("Paper Feed") }}</span>
					<Select
						:model-value="template.html_media"
						:items="mediaOptions"
						:aria-label="__('Paper Feed')"
						:class="selectClass"
						@update:model-value="set('html_media', $event as HtmlMedia)"
					/>
				</label>
				<p :class="hintClass">
					{{ __("Printer driver: paper {0}, media type {1}.", [paperSizeText, mediaText]) }}
				</p>
				<p :class="hintClass">
					{{ __("Use page rotation only if labels come out sideways.") }}
				</p>
			</template>

			<template v-else>
				<label class="block space-y-1">
					<span :class="labelClass">{{ __("Connection") }}</span>
					<Select
						:model-value="template.transport"
						:items="transportOptions"
						:aria-label="__('Connection')"
						:class="selectClass"
						@update:model-value="set('transport', $event as Transport)"
					/>
				</label>
				<div v-if="template.transport === 'Network'" class="grid grid-cols-3 gap-2">
					<label class="col-span-2 space-y-1">
						<span :class="labelClass">{{ __("Printer IP") }}</span>
						<input
							type="text"
							:value="template.printer_ip"
							:class="[inputClass, 'font-mono']"
							placeholder="192.168.1.50"
							@change="set('printer_ip', ($event.target as HTMLInputElement).value.trim())"
						/>
					</label>
					<label class="space-y-1">
						<span :class="labelClass">{{ __("Port") }}</span>
						<NumberInput
							:model-value="template.printer_port"
							:min="1"
							:max="65535"
							:allow-decimal="false"
							size="compact"
							@change="setNumber('printer_port', $event)"
						/>
					</label>
				</div>
				<div v-else class="space-y-1">
					<Button
						variant="outline"
						class="h-control-compact w-full rounded-lg"
						@click="emit('choose-usb')"
					>
						<Usb class="size-4" />
						{{ __("Choose USB Printer") }}
					</Button>
					<p :class="hintClass">
						{{
							__("Windows needs the printer on the WinUSB driver (Zadig). Use Chrome or Edge.")
						}}
					</p>
				</div>
				<div class="grid grid-cols-3 gap-2">
					<label class="space-y-1">
						<span :class="labelClass">{{ __("Direction") }}</span>
						<Select
							:model-value="String(template.tspl_direction)"
							:items="directionOptions"
							:aria-label="__('Direction')"
							:class="selectClass"
							@update:model-value="set('tspl_direction', Number($event))"
						/>
					</label>
					<label class="space-y-1">
						<span :class="labelClass">{{ __("Speed") }}</span>
						<NumberInput
							:model-value="template.tspl_speed"
							:min="1"
							:max="12"
							:allow-decimal="false"
							size="compact"
							@change="setNumber('tspl_speed', $event)"
						/>
					</label>
					<label class="space-y-1">
						<span :class="labelClass">{{ __("Darkness") }}</span>
						<NumberInput
							:model-value="template.tspl_density"
							:min="0"
							:max="15"
							:allow-decimal="false"
							size="compact"
							@change="setNumber('tspl_density', $event)"
						/>
					</label>
				</div>
			</template>
		</section>

		<section class="space-y-2">
			<h4 :class="headingClass">{{ __("Price") }}</h4>
			<label class="block space-y-1">
				<span :class="labelClass">{{ __("Price List (blank = POS Profile)") }}</span>
				<input
					type="text"
					:value="template.price_list"
					:class="inputClass"
					@change="set('price_list', ($event.target as HTMLInputElement).value.trim())"
				/>
			</label>
			<div class="grid grid-cols-2 items-end gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Decimals") }}</span>
					<NumberInput
						:model-value="template.price_decimals"
						:min="0"
						:max="6"
						:allow-decimal="false"
						size="compact"
						@change="setNumber('price_decimals', $event)"
					/>
				</label>
				<label class="flex h-control-compact cursor-pointer items-center gap-2 text-sm">
					<Checkbox
						:checked="template.show_currency_symbol"
						@update:checked="set('show_currency_symbol', Boolean($event))"
					/>
					<span class="select-none">{{ __("Currency symbol") }}</span>
				</label>
			</div>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Usb } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox/Checkbox.vue";
import { Select } from "@/components/ui/select";
import { NumberInput } from "@/components/ui/number-input";
import { inputVariants } from "@/components/ui/input";
import { __ } from "@/lib/translate";
import { rollWidth, round } from "@/services/labels/geometry";
import { driverPaperSize } from "@/services/labels/renderLabel";
import type { HtmlMedia, LabelTemplate, OutputMode, Transport } from "@/services/labels/types";

type NumericKey = {
	[K in keyof LabelTemplate]-?: NonNullable<LabelTemplate[K]> extends number ? K : never;
}[keyof LabelTemplate];

const props = defineProps<{
	template: LabelTemplate;
	posProfile?: string;
}>();

const emit = defineEmits<{
	(e: "update", patch: Partial<LabelTemplate>): void;
	(e: "choose-usb"): void;
}>();

const inputClass = inputVariants({ size: "compact" });
const selectClass = "h-control-compact text-sm";
const headingClass = "text-xs font-semibold text-muted-foreground";
const labelClass = "block text-[0.6875rem] font-medium text-muted-foreground";
const hintClass = "text-xs text-muted-foreground";

const outputOptions = [
	{ label: __("HTML (any printer)"), value: "HTML" },
	{ label: __("TSPL (thermal, native)"), value: "TSPL" },
];
const dpiOptions = ["203", "300", "600"].map((d) => ({ label: `${d} dpi`, value: d }));
const rotationOptions = [
	{ label: __("None"), value: "0" },
	{ label: "90", value: "90" },
	{ label: "270", value: "270" },
];
const mediaOptions = [
	{ label: __("Labels with gaps (recommended)"), value: "Labels with gaps" },
	{ label: __("Continuous (page includes row gap)"), value: "Continuous" },
];
const transportOptions = [
	{ label: __("USB via browser (WebUSB)"), value: "WebUSB" },
	{ label: __("Network (IP)"), value: "Network" },
];
const directionOptions = [
	{ label: "1", value: "1" },
	{ label: "0", value: "0" },
];

const stockFields: {
	key: NumericKey;
	label: string;
	step: number;
	min: number;
	max: number;
	precision: number;
	help?: string;
}[] = [
	{ key: "label_width", label: __("Label Width"), step: 0.5, min: 5, max: 300, precision: 2 },
	{ key: "label_height", label: __("Label Height"), step: 0.5, min: 5, max: 300, precision: 2 },
	{ key: "columns", label: __("Labels Across"), step: 1, min: 1, max: 6, precision: 0 },
	{
		key: "column_gap",
		label: __("Column Gap"),
		step: 0.1,
		min: 0,
		max: 30,
		precision: 2,
		help: __("Liner gap between two labels in a row"),
	},
	{
		key: "row_gap",
		label: __("Row Gap"),
		step: 0.1,
		min: 0,
		max: 30,
		precision: 2,
		help: __("Liner gap between rows, from the bottom of one label to the top of the next"),
	},
	{
		key: "left_margin",
		label: __("Left Margin"),
		step: 0.1,
		min: 0,
		max: 30,
		precision: 2,
		help: __("Liner left of the first label"),
	},
];

const rowWidth = computed(() => round(rollWidth(props.template), 2));

const paperSizeText = computed(() => {
	const p = driverPaperSize(props.template);
	return `${round(p.width, 2)} x ${round(p.height, 2)} mm`;
});

const mediaText = computed(() =>
	props.template.html_media === "Continuous"
		? __("Continuous")
		: __("Labels with gaps, gap {0} mm", [props.template.row_gap]),
);

function set<K extends keyof LabelTemplate>(key: K, value: LabelTemplate[K]) {
	emit("update", { [key]: value } as Partial<LabelTemplate>);
}

function setNumber(key: NumericKey, value: number) {
	if (Number.isFinite(value)) set(key, value as never);
}
</script>
