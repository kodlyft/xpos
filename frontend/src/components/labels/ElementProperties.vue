<template>
	<div class="space-y-4">
		<div class="flex items-center justify-between gap-2">
			<span class="text-sm font-semibold text-foreground">{{ typeLabel }}</span>
			<div class="flex items-center gap-1">
				<Button
					variant="outline"
					size="icon"
					class="size-8 rounded-lg"
					:title="__('Duplicate (Ctrl+D)')"
					:aria-label="__('Duplicate')"
					@click="emit('duplicate')"
				>
					<Copy class="size-4" />
				</Button>
				<Button
					variant="outline"
					size="icon"
					class="size-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
					:title="__('Delete (Del)')"
					:aria-label="__('Delete')"
					@click="emit('remove')"
				>
					<Trash2 class="size-4" />
				</Button>
			</div>
		</div>

		<section class="space-y-2">
			<h4 :class="headingClass">{{ __("Position and Size (mm)") }}</h4>
			<div class="grid grid-cols-4 gap-2">
				<label v-for="f in geometryFields" :key="f" class="space-y-1">
					<span :class="labelClass" class="uppercase">{{ f }}</span>
					<NumberInput
						:model-value="element[f]"
						:step="0.1"
						:precision="2"
						size="compact"
						@change="setNumber(f, $event)"
					/>
				</label>
			</div>
			<label v-if="element.type !== 'line' && element.type !== 'rect'" class="block space-y-1">
				<span :class="labelClass">{{ __("Rotation") }}</span>
				<Select
					:model-value="String(element.rotation)"
					:items="rotationOptions"
					:aria-label="__('Rotation')"
					:class="selectClass"
					@update:model-value="patchCommit({ rotation: Number($event) as Rotation })"
				/>
			</label>
		</section>

		<section v-if="element.type === 'text' || element.type === 'qr'" class="space-y-2">
			<h4 :class="headingClass">{{ __("Content") }}</h4>
			<textarea
				:value="element.content"
				rows="2"
				:class="[inputClass, 'h-auto py-1.5 font-mono']"
				@input="emit('update', { content: ($event.target as HTMLTextAreaElement).value })"
				@change="emit('commit')"
			/>
			<Select
				model-value=""
				:items="fieldOptions"
				:placeholder="__('Insert field')"
				:aria-label="__('Insert field')"
				:class="selectClass"
				@update:model-value="insertField"
			/>
			<div v-if="linkFields.length" class="grid grid-cols-2 gap-2">
				<Select
					:model-value="linkField"
					:items="linkOptions"
					:placeholder="__('Linked record')"
					:aria-label="__('Linked record')"
					:class="selectClass"
					@update:model-value="chooseLink"
				/>
				<Select
					model-value=""
					:items="linkedOptions"
					:placeholder="linkLoading ? __('Loading') : __('Field on linked record')"
					:disabled="!linkField || linkLoading"
					:aria-label="__('Field on linked record')"
					:class="selectClass"
					@update:model-value="insertField"
				/>
			</div>
			<p :class="hintClass">
				{{ __("Mix text and fields, e.g.") }} <code class="font-mono" v-text="examplePlaceholder" />
			</p>
		</section>

		<section v-if="element.type === 'text' && element.font" class="space-y-2">
			<h4 :class="headingClass">
				{{ outputMode === "TSPL" ? __("Printer Font (TSPL)") : __("Font") }}
			</h4>
			<div v-if="outputMode === 'TSPL'" class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Built-in Font") }}</span>
					<Select
						:model-value="element.font.tspl_font"
						:items="tsplFonts"
						:aria-label="__('Built-in Font')"
						:class="selectClass"
						@update:model-value="setFont('tspl_font', $event as TsplFont)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Scale") }}</span>
					<Select
						:model-value="String(element.font.tspl_mul)"
						:items="scaleOptions"
						:aria-label="__('Scale')"
						:class="selectClass"
						@update:model-value="setFont('tspl_mul', Number($event))"
					/>
				</label>
			</div>
			<div v-else class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Family") }}</span>
					<Select
						:model-value="element.font.family"
						:items="familyOptions"
						:aria-label="__('Family')"
						:class="selectClass"
						@update:model-value="setFont('family', $event as LabelFont['family'])"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Size (pt)") }}</span>
					<NumberInput
						:model-value="element.font.size_pt"
						:min="1"
						:step="0.5"
						:precision="1"
						size="compact"
						@change="setFont('size_pt', $event || 8)"
					/>
				</label>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Align") }}</span>
					<Select
						:model-value="element.font.align"
						:items="alignOptions"
						:aria-label="__('Align')"
						:class="selectClass"
						@update:model-value="setFont('align', $event as Align)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("When Too Long") }}</span>
					<Select
						:model-value="element.font.overflow"
						:items="overflowOptions"
						:aria-label="__('When Too Long')"
						:class="selectClass"
						@update:model-value="setFont('overflow', $event as Overflow)"
					/>
				</label>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<label v-if="element.font.overflow === 'wrap'" class="space-y-1">
					<span :class="labelClass">{{ __("Max Lines") }}</span>
					<NumberInput
						:model-value="element.font.max_lines"
						:min="1"
						:max="10"
						:allow-decimal="false"
						size="compact"
						@change="setFont('max_lines', $event || 1)"
					/>
				</label>
				<label
					v-if="outputMode !== 'TSPL'"
					class="flex cursor-pointer items-center gap-2 pt-5 text-sm"
				>
					<Checkbox
						:checked="element.font.bold"
						@update:checked="setFont('bold', Boolean($event))"
					/>
					<span class="select-none">{{ __("Bold") }}</span>
				</label>
			</div>
		</section>

		<section v-if="element.type === 'barcode' && element.barcode" class="space-y-2">
			<h4 :class="headingClass">{{ __("Barcode") }}</h4>
			<label class="block space-y-1">
				<span :class="labelClass">{{ __("Value") }}</span>
				<input
					type="text"
					:value="element.barcode.source"
					:class="[inputClass, 'font-mono']"
					@change="setBarcode('source', ($event.target as HTMLInputElement).value || '{{barcode}}')"
				/>
			</label>
			<Select
				model-value=""
				:items="allFieldOptions"
				:placeholder="__('Use field')"
				:aria-label="__('Use field')"
				:class="selectClass"
				@update:model-value="useBarcodeField"
			/>
			<div v-if="linkFields.length" class="grid grid-cols-2 gap-2">
				<Select
					:model-value="linkField"
					:items="linkOptions"
					:placeholder="__('Linked record')"
					:aria-label="__('Linked record')"
					:class="selectClass"
					@update:model-value="chooseLink"
				/>
				<Select
					model-value=""
					:items="linkedOptions"
					:placeholder="linkLoading ? __('Loading') : __('Field on linked record')"
					:disabled="!linkField || linkLoading"
					:aria-label="__('Field on linked record')"
					:class="selectClass"
					@update:model-value="useBarcodeField"
				/>
			</div>
			<div class="grid grid-cols-2 gap-2">
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Type") }}</span>
					<Select
						:model-value="element.barcode.symbology"
						:items="symbologyOptions"
						:aria-label="__('Type')"
						:class="selectClass"
						@update:model-value="setBarcode('symbology', $event as Symbology)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Bar Width") }}</span>
					<Select
						:model-value="String(element.barcode.narrow_dots)"
						:items="barWidthOptions"
						:aria-label="__('Bar Width')"
						:class="selectClass"
						@update:model-value="setBarcode('narrow_dots', Number($event))"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Align") }}</span>
					<Select
						:model-value="element.barcode.align"
						:items="alignOptions"
						:aria-label="__('Align')"
						:class="selectClass"
						@update:model-value="setBarcode('align', $event as Align)"
					/>
				</label>
				<label class="space-y-1">
					<span :class="labelClass">{{ __("Digits Size (pt)") }}</span>
					<NumberInput
						:model-value="element.barcode.text_size_pt"
						:min="0"
						:step="0.5"
						:precision="1"
						:disabled="!element.barcode.show_text"
						size="compact"
						@change="setBarcode('text_size_pt', $event)"
					/>
				</label>
			</div>
			<label class="flex cursor-pointer items-center gap-2 text-sm">
				<Checkbox
					:checked="element.barcode.show_text"
					@update:checked="setBarcode('show_text', Boolean($event))"
				/>
				<span class="select-none">{{ __("Show digits under bars") }}</span>
			</label>
			<p :class="hintClass">
				{{
					__(
						"Auto uses the item's barcode type (EAN-13 etc.). Values that fail the check digit print as CODE 128.",
					)
				}}
			</p>
		</section>

		<section v-if="element.type === 'rect'" class="space-y-2">
			<label class="block space-y-1">
				<span :class="labelClass">{{ __("Border (mm)") }}</span>
				<NumberInput
					:model-value="element.stroke_mm"
					:min="0.1"
					:step="0.1"
					:precision="2"
					size="compact"
					@change="patchCommit({ stroke_mm: $event || 0.3 })"
				/>
			</label>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { Copy, Trash2 } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox/Checkbox.vue";
import { Select } from "@/components/ui/select";
import { NumberInput } from "@/components/ui/number-input";
import { inputVariants } from "@/components/ui/input";
import { __ } from "@/lib/translate";
import { fetchLinkFields } from "@/services/labels/api";
import type {
	Align,
	BarcodeOptions,
	LabelElement,
	LabelField,
	LabelFont,
	OutputMode,
	Overflow,
	Rotation,
	Symbology,
	TsplFont,
} from "@/services/labels/types";

const props = defineProps<{
	element: LabelElement;
	fields: LabelField[];
	outputMode: OutputMode;
	dpi: number;
	labelWidth: number;
	labelHeight: number;
}>();

const emit = defineEmits<{
	(e: "update", patch: Partial<LabelElement>): void;
	(e: "commit"): void;
	(e: "duplicate"): void;
	(e: "remove"): void;
}>();

const inputClass = inputVariants({ size: "compact" });
const selectClass = "h-control-compact text-sm";
const headingClass = "text-xs font-semibold text-muted-foreground";
const labelClass = "block text-[0.6875rem] font-medium text-muted-foreground";
const hintClass = "text-xs text-muted-foreground";

const geometryFields = ["x", "y", "w", "h"] as const;
const examplePlaceholder = "Price: {" + "{price}" + "}";

const typeLabel = computed(
	() =>
		({
			text: __("Text"),
			barcode: __("Barcode"),
			qr: __("QR Code"),
			line: __("Line"),
			rect: __("Box"),
		})[props.element.type],
);

const rotationOptions = [0, 90, 180, 270].map((r) => ({ label: `${r} deg`, value: String(r) }));
const scaleOptions = [1, 2, 3, 4].map((m) => ({ label: `${m}x`, value: String(m) }));
const familyOptions = [
	{ label: __("Monospace"), value: "mono" },
	{ label: __("Sans-serif"), value: "sans" },
];
const alignOptions = [
	{ label: __("Left"), value: "left" },
	{ label: __("Center"), value: "center" },
	{ label: __("Right"), value: "right" },
];
const overflowOptions = [
	{ label: __("Shrink to fit"), value: "shrink" },
	{ label: __("Wrap lines"), value: "wrap" },
	{ label: __("Cut with dots"), value: "ellipsis" },
	{ label: __("Cut"), value: "clip" },
];
const symbologyOptions = [
	{ label: __("Auto (from item)"), value: "auto" },
	{ label: "EAN-13", value: "ean13" },
	{ label: "EAN-8", value: "ean8" },
	{ label: "UPC-A", value: "upca" },
	{ label: "CODE 128", value: "code128" },
	{ label: "CODE 39", value: "code39" },
	{ label: "ITF", value: "itf" },
];

const barWidthOptions = computed(() => [
	{ label: __("Auto (fit)"), value: "0" },
	...[1, 2, 3, 4].map((d) => ({
		label: `${d} ${d === 1 ? __("dot") : __("dots")} (${((d * 25.4) / props.dpi).toFixed(2)} mm)`,
		value: String(d),
	})),
]);

const tsplFonts = computed(() => {
	const cells =
		props.dpi >= 300
			? { "1": "12x20", "2": "16x28", "3": "24x32", "4": "32x48", "5": "48x64" }
			: { "1": "8x12", "2": "12x20", "3": "16x24", "4": "24x32", "5": "32x48" };
	return Object.entries(cells).map(([value, size]) => ({
		value,
		label: `${__("Font")} ${value} (${size} ${__("dots")})`,
	}));
});

function asOption(f: LabelField) {
	return { label: `${f.label} (${f.fieldname})`, value: f.fieldname };
}

const allFieldOptions = computed(() => props.fields.map(asOption));
const fieldOptions = computed(() => [
	...props.fields.filter((f) => f.group === "Label").map(asOption),
	...props.fields.filter((f) => f.group === "Item").map(asOption),
]);

const linkFields = computed(() => props.fields.filter((f) => f.group === "Item" && f.link_doctype));
const linkOptions = computed(() =>
	linkFields.value.map((f) => ({ label: `${f.label} (${f.link_doctype})`, value: f.fieldname })),
);
const linkField = ref("");
const linkedFields = ref<LabelField[]>([]);
const linkedOptions = computed(() => linkedFields.value.map(asOption));
const linkLoading = ref(false);
const linkedCache = new Map<string, LabelField[]>();

async function chooseLink(field: string | undefined) {
	linkField.value = field ?? "";
	linkedFields.value = [];
	if (!field) return;
	const cached = linkedCache.get(field);
	if (cached) {
		linkedFields.value = cached;
		return;
	}
	linkLoading.value = true;
	try {
		const list = await fetchLinkFields(field);
		linkedCache.set(field, list);
		if (linkField.value === field) linkedFields.value = list;
	} catch {
		linkField.value = "";
	} finally {
		linkLoading.value = false;
	}
}

function patchCommit(p: Partial<LabelElement>) {
	emit("update", p);
	emit("commit");
}

function setNumber(field: (typeof geometryFields)[number], value: number) {
	if (!Number.isFinite(value)) return;
	const el = props.element;
	if (field === "x") value = Math.min(Math.max(value, 0), props.labelWidth - el.w);
	if (field === "y") value = Math.min(Math.max(value, 0), props.labelHeight - el.h);
	if (field === "w") value = Math.min(Math.max(value, 0.5), props.labelWidth - el.x);
	if (field === "h") value = Math.min(Math.max(value, 0.3), props.labelHeight - el.y);
	patchCommit({ [field]: Math.round(value * 1000) / 1000 });
}

function setFont<K extends keyof LabelFont>(key: K, value: LabelFont[K]) {
	patchCommit({ font: { ...props.element.font!, [key]: value } });
}

function setBarcode<K extends keyof BarcodeOptions>(key: K, value: BarcodeOptions[K]) {
	patchCommit({ barcode: { ...props.element.barcode!, [key]: value } });
}

function insertField(field: string | undefined) {
	if (!field) return;
	const current = props.element.content || "";
	patchCommit({ content: `${current}${current && !current.endsWith(" ") ? " " : ""}{{${field}}}` });
}

function useBarcodeField(field: string | undefined) {
	if (field) setBarcode("source", `{{${field}}}`);
}
</script>
