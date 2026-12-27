<template>
	<div class="flex h-full flex-col overflow-hidden">
		<PageHeader
			:title="__('Label Designer')"
			:subtitle="subtitle"
			:icon="PenTool"
			class="mx-3 mt-2 rounded-xl border border-border bg-card/70 px-2 py-2 shadow-raised backdrop-blur-sm sm:px-3"
		>
			<template #leading>
				<Button
					variant="ghost"
					size="icon-sm"
					:title="__('Back to Barcode Printer')"
					:aria-label="__('Back to Barcode Printer')"
					@click="goBack"
				>
					<ArrowLeft class="size-4" />
				</Button>
			</template>
			<template #meta>
				<span
					v-if="dirty"
					class="shrink-0 rounded-lg border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning"
				>
					{{ __("Unsaved") }}
				</span>
			</template>
			<Select
				:model-value="current.name"
				:items="templateOptions"
				:placeholder="__('Open template')"
				:aria-label="__('Open template')"
				class="h-control-compact w-56 text-sm"
				@update:model-value="onPickTemplate"
			/>
			<Button variant="outline" size="sm" class="rounded-lg" @click="helpOpen = true">
				<CircleHelp class="size-4" />{{ __("Printer Setup Help") }}
			</Button>
			<Button variant="outline" size="sm" class="rounded-lg" @click="guardDirty(newDesign)">
				<FilePlus class="size-4" />{{ __("New") }}
			</Button>
			<Button variant="outline" size="sm" class="rounded-lg" @click="openSaveAs">
				{{ __("Save As") }}
			</Button>
			<Button
				variant="outline"
				size="icon-sm"
				class="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
				:disabled="!current.name"
				:title="__('Delete template')"
				:aria-label="__('Delete template')"
				@click="askConfirm(__('Delete template?'), __('This cannot be undone.'), removeTemplate)"
			>
				<Trash2 class="size-4" />
			</Button>
			<Button size="sm" class="rounded-lg shadow-primary" :disabled="isSaving" @click="save">
				<Save class="size-4" />{{ isSaving ? __("Saving...") : __("Save") }}
			</Button>
		</PageHeader>

		<div class="flex min-h-0 flex-1 gap-3 overflow-hidden p-3">
			<aside
				class="flex w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/50 shadow-raised"
			>
				<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 xpos-scrollbar">
					<section>
						<h3 class="mb-2 text-xs font-semibold text-muted-foreground">
							{{ __("Add Element") }}
						</h3>
						<div class="grid grid-cols-3 gap-1.5">
							<button
								v-for="p in palette"
								:key="p.key"
								type="button"
								class="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-raised py-2 text-xs font-medium text-foreground shadow-raised transition-colors duration-fast hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
								@click="addElement(p.key)"
							>
								<component :is="p.icon" class="size-4 text-primary" />
								{{ p.label }}
							</button>
						</div>
					</section>

					<section v-if="current.elements.length">
						<div class="mb-2 flex items-center justify-between">
							<h3 class="text-xs font-semibold text-muted-foreground">{{ __("Elements") }}</h3>
							<button
								type="button"
								class="text-xs font-medium text-primary hover:underline"
								@click="selectAll"
							>
								{{ __("Select All") }}
							</button>
						</div>
						<div class="overflow-hidden rounded-xl border-t border-border">
							<button
								v-for="el in current.elements"
								:key="el.id"
								type="button"
								class="flex min-h-9 w-full items-center gap-2 border-x border-b border-x-border border-b-border/70 px-2.5 py-1.5 text-start text-xs transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
								:class="
									selectedIds.includes(el.id)
										? 'bg-surface-selected text-surface-selected-foreground'
										: 'bg-card hover:bg-surface-hover'
								"
								@click="onListClick($event, el.id)"
							>
								<component :is="iconFor(el.type)" class="size-3.5 shrink-0" />
								<span class="truncate font-mono">{{ describe(el) }}</span>
							</button>
						</div>
						<p class="mt-1.5 text-[0.6875rem] text-muted-foreground">
							{{ __("Shift or Ctrl click to select more than one.") }}
						</p>
					</section>

					<div class="border-t border-border pt-3">
						<h3 class="mb-2 text-xs font-semibold text-muted-foreground">{{ __("Template") }}</h3>
						<TemplateSettings
							:template="current"
							:pos-profile="posStore.profileName"
							@update="updateTemplate"
							@choose-usb="chooseUsb"
						/>
					</div>
				</div>
			</aside>

			<section
				class="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card/50 shadow-raised"
			>
				<div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
					<div class="relative w-72">
						<div
							class="relative flex h-control-compact items-center rounded-lg border border-border bg-card shadow-inset transition-[border-color,box-shadow] duration-fast focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/12"
						>
							<Search
								class="pointer-events-none absolute inset-s-2.5 size-4 text-muted-foreground"
								aria-hidden="true"
							/>
							<input
								v-model="previewQuery"
								type="text"
								autocomplete="off"
								:placeholder="__('Preview with item')"
								:aria-label="__('Preview with item')"
								class="h-full w-full min-w-0 bg-transparent ps-9 pe-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
								@input="onPreviewSearch"
								@focus="showPreviewResults = true"
								@blur="hidePreviewResults"
							/>
						</div>
						<div
							v-if="showPreviewResults && previewResults.length"
							class="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-border bg-popover shadow-raised xpos-scrollbar"
						>
							<button
								v-for="it in previewResults"
								:key="it.item_code"
								type="button"
								class="flex w-full min-w-0 flex-col px-3 py-1.5 text-start hover:bg-surface-hover"
								@mousedown.prevent="pickPreviewItem(it)"
							>
								<span class="truncate text-sm font-semibold text-foreground" dir="auto">
									{{ it.item_name }}
								</span>
								<span class="truncate font-mono text-[0.6875rem] text-muted-foreground">
									{{ it.item_code }}
								</span>
							</button>
						</div>
					</div>
					<span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">
						<template v-if="previewItem">
							{{ previewItem.item_code
							}}<template v-if="previewLoading"> ({{ __("loading") }})</template>
						</template>
						<template v-else>
							{{ __("Sample values shown. Pick an item to see real data and barcodes.") }}
						</template>
					</span>

					<div class="flex items-center gap-1">
						<Button
							variant="ghost"
							size="icon-sm"
							:disabled="!canUndo"
							:title="__('Undo (Ctrl+Z)')"
							:aria-label="__('Undo')"
							@click="undo"
						>
							<Undo2 class="size-4" />
						</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							:disabled="!canRedo"
							:title="__('Redo (Ctrl+Y)')"
							:aria-label="__('Redo')"
							@click="redo"
						>
							<Redo2 class="size-4" />
						</Button>
						<div class="mx-1 h-6 w-px bg-border" />
						<Button
							variant="ghost"
							size="icon-sm"
							:title="__('Zoom out (Ctrl+scroll)')"
							:aria-label="__('Zoom out')"
							@click="setZoom(zoom / ZOOM_STEP)"
						>
							<ZoomOut class="size-4" />
						</Button>
						<button
							type="button"
							class="w-12 rounded-md text-center text-xs font-semibold tabular-nums text-muted-foreground hover:bg-surface-hover"
							:title="__('Reset zoom')"
							@click="setZoom(DEFAULT_ZOOM)"
						>
							{{ Math.round((zoom / DEFAULT_ZOOM) * 100) }}%
						</button>
						<Button
							variant="ghost"
							size="icon-sm"
							:title="__('Zoom in (Ctrl+scroll)')"
							:aria-label="__('Zoom in')"
							@click="setZoom(zoom * ZOOM_STEP)"
						>
							<ZoomIn class="size-4" />
						</Button>
						<Select
							:model-value="String(snap)"
							:items="snapOptions"
							:aria-label="__('Snap to grid')"
							class="h-control-compact w-28 text-sm"
							@update:model-value="snap = Number($event)"
						/>
						<label class="flex cursor-pointer items-center gap-1.5 px-1 text-sm">
							<Checkbox :checked="showGrid" @update:checked="showGrid = Boolean($event)" />
							<span class="select-none">{{ __("Grid") }}</span>
						</label>
						<div class="mx-1 h-6 w-px bg-border" />
						<Button
							variant="outline"
							size="sm"
							class="rounded-lg"
							:disabled="isPrinting"
							@click="printCalibration"
						>
							<Crosshair class="size-4" />{{ __("Calibrate") }}
						</Button>
						<Button
							size="sm"
							class="rounded-lg shadow-primary"
							:disabled="isPrinting || !previewItem"
							@click="printTest"
						>
							<Printer class="size-4" />{{ __("Test Print") }}
						</Button>
					</div>
				</div>

				<div
					v-if="selectedIds.length"
					class="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-surface-sunken px-3 py-1.5"
				>
					<span class="me-2 text-xs font-semibold text-muted-foreground tabular-nums">
						{{ __("{0} selected", [String(selectedIds.length)]) }}
					</span>
					<template v-if="selectedIds.length > 1">
						<Button
							v-for="a in alignActions"
							:key="a.mode"
							variant="ghost"
							size="icon-sm"
							:title="a.label"
							:aria-label="a.label"
							@click="alignSelected(a.mode)"
						>
							<component :is="a.icon" class="size-4" />
						</Button>
						<div class="mx-1 h-6 w-px bg-border" />
					</template>
					<Button variant="ghost" size="sm" class="rounded-lg" @click="duplicateSelected">
						<Copy class="size-4" />{{ __("Duplicate") }}
					</Button>
					<Button
						variant="ghost"
						size="sm"
						class="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
						@click="removeSelected"
					>
						<Trash2 class="size-4" />{{ __("Delete") }}
					</Button>
					<Button variant="ghost" size="sm" class="ms-auto rounded-lg" @click="selectedIds = []">
						<X class="size-4" />{{ __("Clear selection") }}
					</Button>
				</div>

				<div
					ref="canvasScroller"
					class="min-h-0 flex-1 overflow-auto bg-surface-sunken p-8 xpos-scrollbar"
					@pointerdown.self="selectedIds = []"
					@wheel="onWheel"
				>
					<div class="flex flex-col items-start gap-6">
						<LabelCanvas
							:template="current"
							:record="previewRecord"
							:selected-ids="selectedIds"
							:zoom="zoom"
							:snap="snap"
							:show-grid="showGrid"
							@select="selectedIds = $event"
							@update="updateElements"
							@commit="commit"
						/>

						<div class="space-y-1">
							<p class="text-xs text-muted-foreground">
								{{ __("Printed row") }} ({{ paper.width }} x {{ paper.height }} mm<template
									v-if="current.output_mode === 'HTML'"
									>, {{ __("set this as the printer paper size") }},
									{{ mediaHint }}</template
								>)
							</p>
							<div class="inline-block rounded-lg bg-white shadow-raised" v-html="rowPreview" />
						</div>

						<div
							v-if="warnings.length"
							class="space-y-0.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning"
						>
							<p v-for="w in warnings" :key="w">{{ w }}</p>
						</div>
					</div>
				</div>
			</section>

			<aside
				class="flex w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/50 shadow-raised"
			>
				<div class="min-h-0 flex-1 overflow-y-auto p-3 xpos-scrollbar">
					<ElementProperties
						v-if="selectedElement"
						:key="selectedElement.id"
						:element="selectedElement"
						:fields="fields"
						:output-mode="current.output_mode"
						:dpi="current.dpi"
						:label-width="current.label_width"
						:label-height="current.label_height"
						@update="updateElements([{ id: selectedElement!.id, patch: $event }])"
						@commit="commit"
						@duplicate="duplicateSelected"
						@remove="removeSelected"
					/>
					<div v-else-if="selectedIds.length > 1" class="space-y-3">
						<p class="text-sm font-semibold text-foreground">
							{{ __("{0} elements selected", [String(selectedIds.length)]) }}
						</p>
						<div class="grid grid-cols-3 gap-1.5">
							<Button
								v-for="a in alignActions"
								:key="a.mode"
								variant="outline"
								size="sm"
								class="rounded-lg"
								:title="a.label"
								:aria-label="a.label"
								@click="alignSelected(a.mode)"
							>
								<component :is="a.icon" class="size-4" />
							</Button>
						</div>
						<div class="grid grid-cols-2 gap-1.5">
							<Button variant="outline" size="sm" class="rounded-lg" @click="duplicateSelected">
								<Copy class="size-4" />{{ __("Duplicate") }}
							</Button>
							<Button
								variant="outline"
								size="sm"
								class="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
								@click="removeSelected"
							>
								<Trash2 class="size-4" />{{ __("Delete") }}
							</Button>
						</div>
						<p class="text-xs text-muted-foreground">
							{{ __("Drag any selected element to move them together.") }}
						</p>
					</div>
					<div v-else class="space-y-2 text-xs text-muted-foreground">
						<p class="text-sm font-semibold text-foreground">{{ __("No element selected") }}</p>
						<p>{{ __("Click an element on the label to edit it, or add one from the left.") }}</p>
						<ul class="list-disc space-y-1 ps-4">
							<li>{{ __("Drag to move, drag the handles to resize.") }}</li>
							<li>
								{{
									__("Shift or Ctrl click, or drag a box on the label, to select several.")
								}}
							</li>
							<li>{{ __("Arrow keys nudge 0.1 mm (Shift: 1 mm).") }}</li>
							<li>{{ __("Ctrl+scroll zooms the canvas.") }}</li>
							<li>
								{{
									__(
										"Delete removes, Ctrl+A selects all, Ctrl+D duplicates, Ctrl+Z undoes, Ctrl+S saves.",
									)
								}}
							</li>
						</ul>
					</div>
				</div>
			</aside>
		</div>

		<LabelPrinterHelp v-model:open="helpOpen" :template="current" />

		<Dialog :open="saveAsOpen" @update:open="saveAsOpen = $event">
			<DialogContent class="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>{{ __("Save As New Template") }}</DialogTitle>
				</DialogHeader>
				<Input
					v-model="saveAsName"
					type="text"
					:placeholder="__('Template name')"
					@keydown.enter="saveAs"
				/>
				<DialogFooter>
					<Button variant="outline" @click="saveAsOpen = false">{{ __("Cancel") }}</Button>
					<Button :disabled="!saveAsName.trim() || isSaving" @click="saveAs">{{
						__("Save")
					}}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>

		<Dialog :open="confirmState.open" @update:open="confirmState.open = $event">
			<DialogContent class="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>{{ confirmState.title }}</DialogTitle>
					<DialogDescription>{{ confirmState.message }}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="outline" @click="confirmState.open = false">{{ __("Cancel") }}</Button>
					<Button @click="runConfirm">{{ __("Continue") }}</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</div>
</template>

<script setup lang="ts">
import { userLocale } from "@/utils/datetime";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
	AlignCenterHorizontal,
	AlignCenterVertical,
	AlignEndHorizontal,
	AlignEndVertical,
	AlignStartHorizontal,
	AlignStartVertical,
	ArrowLeft,
	Barcode,
	Braces,
	CircleHelp,
	Copy,
	Crosshair,
	FilePlus,
	Minus,
	PenTool,
	Printer,
	QrCode,
	Redo2,
	Save,
	Search,
	Square,
	Trash2,
	Type,
	Undo2,
	X,
	ZoomIn,
	ZoomOut,
} from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox/Checkbox.vue";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import LabelCanvas from "@/components/labels/LabelCanvas.vue";
import ElementProperties from "@/components/labels/ElementProperties.vue";
import TemplateSettings from "@/components/labels/TemplateSettings.vue";
import LabelPrinterHelp from "@/components/labels/LabelPrinterHelp.vue";
import { call, showError, showSuccess } from "@/services/api";
import { __ } from "@/lib/translate";
import { usePosStore } from "@/stores/posStore";
import {
	deleteTemplate,
	fetchDefaultTemplateName,
	fetchLabelData,
	fetchLabelFields,
	fetchTemplates,
	saveTemplate,
} from "@/services/labels/api";
import { columnOrigin, rollWidth } from "@/services/labels/geometry";
import { driverPaperSize, renderLabelInner } from "@/services/labels/renderLabel";
import { chooseUsbPrinter, printWithTemplate } from "@/services/labels/transports";
import {
	defaultBarcode,
	defaultFont,
	newTemplate,
	type ElementPatch,
	type ElementType,
	type LabelElement,
	type LabelField,
	type LabelRecord,
	type LabelTemplate,
} from "@/services/labels/types";

interface SearchItem {
	item_code: string;
	item_name: string;
	barcodes?: { barcode: string; barcode_type?: string }[];
}

type AlignMode = "left" | "hcenter" | "right" | "top" | "vmiddle" | "bottom";

const DEFAULT_ZOOM = 12;
const MIN_ZOOM = 4;
const MAX_ZOOM = 40;
const ZOOM_STEP = 1.15;

const route = useRoute();
const router = useRouter();
const posStore = usePosStore();

const templates = ref<LabelTemplate[]>([]);
const current = ref<LabelTemplate>(newTemplate());
const savedSnapshot = ref(JSON.stringify(current.value));
const selectedIds = ref<string[]>([]);
const fields = ref<LabelField[]>([]);
const zoom = ref(DEFAULT_ZOOM);
const snap = ref(0.5);
const showGrid = ref(true);
const isSaving = ref(false);
const isPrinting = ref(false);
const warnings = ref<string[]>([]);
const canvasScroller = ref<HTMLElement | null>(null);

const dirty = computed(() => JSON.stringify(current.value) !== savedSnapshot.value);
const subtitle = computed(() => current.value.template_name || __("Untitled template"));
const selectedElements = computed(() =>
	current.value.elements.filter((e) => selectedIds.value.includes(e.id)),
);
const selectedElement = computed(() =>
	selectedElements.value.length === 1 ? selectedElements.value[0] : null,
);
const templateOptions = computed(() =>
	templates.value.map((t) => ({
		label: t.is_default ? `${t.template_name} (${__("default")})` : t.template_name,
		value: t.name,
	})),
);
const snapOptions = [
	{ label: __("No snap"), value: "0" },
	{ label: "0.1 mm", value: "0.1" },
	{ label: "0.5 mm", value: "0.5" },
	{ label: "1 mm", value: "1" },
];
const paper = computed(() => {
	const p = driverPaperSize(current.value);
	return { width: +p.width.toFixed(2), height: +p.height.toFixed(2) };
});
const mediaHint = computed(() =>
	current.value.html_media === "Continuous"
		? __("media: continuous")
		: __("media: labels with gaps, gap {0} mm", [current.value.row_gap]),
);

const alignActions: { mode: AlignMode; label: string; icon: Component }[] = [
	{ mode: "left", label: __("Align left"), icon: AlignStartVertical },
	{ mode: "hcenter", label: __("Align center"), icon: AlignCenterVertical },
	{ mode: "right", label: __("Align right"), icon: AlignEndVertical },
	{ mode: "top", label: __("Align top"), icon: AlignStartHorizontal },
	{ mode: "vmiddle", label: __("Align middle"), icon: AlignCenterHorizontal },
	{ mode: "bottom", label: __("Align bottom"), icon: AlignEndHorizontal },
];

const past: string[] = [];
const future: string[] = [];
let lastCommitted = savedSnapshot.value;
const historyTick = ref(0);
const canUndo = computed(() => historyTick.value >= 0 && past.length > 0);
const canRedo = computed(() => historyTick.value >= 0 && future.length > 0);

function resetHistory() {
	past.length = 0;
	future.length = 0;
	lastCommitted = JSON.stringify(current.value);
	historyTick.value++;
}

function commit() {
	const now = JSON.stringify(current.value);
	if (now === lastCommitted) return;
	past.push(lastCommitted);
	if (past.length > 100) past.shift();
	future.length = 0;
	lastCommitted = now;
	historyTick.value++;
}

function restore(snapshot: string) {
	current.value = JSON.parse(snapshot);
	lastCommitted = snapshot;
	const ids = new Set(current.value.elements.map((e) => e.id));
	selectedIds.value = selectedIds.value.filter((id) => ids.has(id));
	historyTick.value++;
}

function undo() {
	commit();
	const prev = past.pop();
	if (!prev) return;
	future.push(lastCommitted);
	restore(prev);
}

function redo() {
	const next = future.pop();
	if (!next) return;
	past.push(lastCommitted);
	restore(next);
}

function updateElements(patches: ElementPatch[]) {
	for (const { id, patch } of patches) {
		const el = current.value.elements.find((e) => e.id === id);
		if (el) Object.assign(el, patch);
	}
}

function updateTemplate(patch: Partial<LabelTemplate>) {
	Object.assign(current.value, patch);
	if ("label_width" in patch || "label_height" in patch) fitElementsToLabel();
	commit();
}

function fitElementsToLabel() {
	const W = current.value.label_width;
	const H = current.value.label_height;
	for (const el of current.value.elements) {
		el.w = Math.min(el.w, W);
		el.h = Math.min(el.h, H);
		el.x = Math.min(Math.max(el.x, 0), W - el.w);
		el.y = Math.min(Math.max(el.y, 0), H - el.h);
	}
}

function reportError(err: unknown) {
	const msg = err instanceof Error ? err.message : String(err);
	showError(msg === "__offline__" ? __("You are offline.") : msg || __("Something went wrong."));
}

function uid(): string {
	return Math.random().toString(36).slice(2, 10);
}

function round3(v: number): number {
	return Math.round(v * 1000) / 1000;
}

const palette: { key: ElementType | "field"; label: string; icon: Component }[] = [
	{ key: "field", label: __("Field"), icon: Braces },
	{ key: "text", label: __("Text"), icon: Type },
	{ key: "barcode", label: __("Barcode"), icon: Barcode },
	{ key: "qr", label: __("QR"), icon: QrCode },
	{ key: "line", label: __("Line"), icon: Minus },
	{ key: "rect", label: __("Box"), icon: Square },
];

function iconFor(type: ElementType): Component {
	return palette.find((p) => p.key === type)?.icon ?? Type;
}

function describe(el: LabelElement): string {
	if (el.type === "barcode") return el.barcode?.source ?? "";
	if (el.type === "text" || el.type === "qr") return el.content || __("(empty)");
	return el.type === "line" ? __("Line") : __("Box");
}

function makeElement(kind: ElementType | "field"): LabelElement {
	const W = current.value.label_width;
	const H = current.value.label_height;
	const box = (w: number, h: number) => ({
		x: 1,
		y: 1,
		w: Math.min(w, W - 1),
		h: Math.min(h, H - 1),
		rotation: 0 as const,
	});
	switch (kind) {
		case "field":
			return {
				id: uid(),
				type: "text",
				...box(W - 2, 3.5),
				content: "{{item_name}}",
				font: defaultFont(),
			};
		case "text":
			return { id: uid(), type: "text", ...box(W - 2, 3.5), content: __("Text"), font: defaultFont() };
		case "barcode":
			return {
				id: uid(),
				type: "barcode",
				...box(W - 2, Math.min(12, H / 2)),
				barcode: defaultBarcode(),
			};
		case "qr":
			return { id: uid(), type: "qr", ...box(12, 12), content: "{{barcode}}" };
		case "line":
			return { id: uid(), type: "line", ...box(W - 2, 0.3) };
		default:
			return { id: uid(), type: "rect", ...box(W - 2, H - 2), stroke_mm: 0.3 };
	}
}

function addElement(kind: ElementType | "field") {
	const el = makeElement(kind);
	current.value.elements.push(el);
	selectedIds.value = [el.id];
	commit();
}

function onListClick(ev: MouseEvent, id: string) {
	if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
		selectedIds.value = selectedIds.value.includes(id)
			? selectedIds.value.filter((x) => x !== id)
			: [...selectedIds.value, id];
	} else {
		selectedIds.value = [id];
	}
}

function selectAll() {
	selectedIds.value = current.value.elements.map((e) => e.id);
}

function duplicateSelected() {
	const els = selectedElements.value;
	if (!els.length) return;
	const W = current.value.label_width;
	const H = current.value.label_height;
	const copies = els.map((el) => {
		const copy: LabelElement = JSON.parse(JSON.stringify(el));
		copy.id = uid();
		copy.x = round3(Math.min(el.x + 1, W - el.w));
		copy.y = round3(Math.min(el.y + 1, H - el.h));
		return copy;
	});
	current.value.elements.push(...copies);
	selectedIds.value = copies.map((c) => c.id);
	commit();
}

function removeSelected() {
	if (!selectedIds.value.length) return;
	const ids = new Set(selectedIds.value);
	current.value.elements = current.value.elements.filter((e) => !ids.has(e.id));
	selectedIds.value = [];
	commit();
}

function nudge(dx: number, dy: number) {
	const els = selectedElements.value;
	if (!els.length) return;
	const left = Math.min(...els.map((e) => e.x));
	const top = Math.min(...els.map((e) => e.y));
	const right = Math.max(...els.map((e) => e.x + e.w));
	const bottom = Math.max(...els.map((e) => e.y + e.h));
	const mx = Math.min(Math.max(dx, -left), current.value.label_width - right);
	const my = Math.min(Math.max(dy, -top), current.value.label_height - bottom);
	for (const el of els) {
		el.x = round3(el.x + mx);
		el.y = round3(el.y + my);
	}
	commit();
}

function alignSelected(mode: AlignMode) {
	const els = selectedElements.value;
	if (els.length < 2) return;
	const left = Math.min(...els.map((e) => e.x));
	const top = Math.min(...els.map((e) => e.y));
	const right = Math.max(...els.map((e) => e.x + e.w));
	const bottom = Math.max(...els.map((e) => e.y + e.h));
	for (const el of els) {
		if (mode === "left") el.x = left;
		else if (mode === "hcenter") el.x = round3((left + right) / 2 - el.w / 2);
		else if (mode === "right") el.x = round3(right - el.w);
		else if (mode === "top") el.y = top;
		else if (mode === "vmiddle") el.y = round3((top + bottom) / 2 - el.h / 2);
		else el.y = round3(bottom - el.h);
	}
	commit();
}

function setZoom(value: number, anchor?: { x: number; y: number }) {
	const next = Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
	const el = canvasScroller.value;
	if (next === zoom.value) return;
	if (!el || !anchor) {
		zoom.value = next;
		return;
	}
	const ratio = next / zoom.value;
	const contentX = el.scrollLeft + anchor.x;
	const contentY = el.scrollTop + anchor.y;
	zoom.value = next;
	nextTick(() => {
		el.scrollLeft = contentX * ratio - anchor.x;
		el.scrollTop = contentY * ratio - anchor.y;
	});
}

function onWheel(ev: WheelEvent) {
	if (!ev.ctrlKey && !ev.metaKey) return;
	ev.preventDefault();
	const rect = canvasScroller.value!.getBoundingClientRect();
	const factor = Math.exp(-ev.deltaY * 0.002);
	setZoom(zoom.value * factor, { x: ev.clientX - rect.left, y: ev.clientY - rect.top });
}

function isEditingText(target: EventTarget | null): boolean {
	const el = target as HTMLElement | null;
	if (!el) return false;
	if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
	if (el.tagName !== "INPUT") return false;
	return !["checkbox", "radio", "button"].includes((el as HTMLInputElement).type);
}

const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

function designerAction(e: KeyboardEvent): (() => void) | null {
	const mod = e.ctrlKey || e.metaKey;
	const key = e.key.toLowerCase();
	if (mod && key === "s") return save;
	if (isEditingText(e.target) || saveAsOpen.value || confirmState.open || helpOpen.value) return null;
	if (mod && key === "z") return e.shiftKey ? redo : undo;
	if (mod && key === "y") return redo;
	if (mod && key === "a") return selectAll;
	if (mod && key === "d") return duplicateSelected;
	if (!selectedIds.value.length) return null;
	if (e.key === "Delete" || e.key === "Backspace") return removeSelected;
	if (e.key === "Escape") return () => (selectedIds.value = []);
	const dir = ARROWS[e.key];
	if (!dir) return null;
	const step = e.shiftKey ? 1 : 0.1;
	return () => nudge(dir[0] * step, dir[1] * step);
}

function onKeydown(e: KeyboardEvent) {
	const action = designerAction(e);
	if (!action) return;
	e.preventDefault();
	e.stopPropagation();
	action();
}

function starterTemplate(): LabelTemplate {
	const t = newTemplate("");
	const line = (y: number, content: string): LabelElement => ({
		id: uid(),
		type: "text",
		x: 1.5,
		y,
		w: 29,
		h: 3.4,
		rotation: 0,
		content,
		font: defaultFont(),
	});
	t.elements = [
		line(1.2, "{{item_name}}"),
		line(4.8, "Price: {{price}}"),
		{
			id: uid(),
			type: "barcode",
			x: 1.5,
			y: 8.8,
			w: 29,
			h: 14.7,
			rotation: 0,
			barcode: { ...defaultBarcode(), align: "left" },
		},
	];
	return t;
}

function load(t: LabelTemplate) {
	current.value = JSON.parse(JSON.stringify(t));
	savedSnapshot.value = JSON.stringify(current.value);
	selectedIds.value = [];
	resetHistory();
	if (current.value.name && route.query.template !== current.value.name) {
		router.replace({ query: { ...route.query, template: current.value.name } });
	}
}

function newDesign() {
	load(starterTemplate());
	savedSnapshot.value = "";
}

async function loadTemplates(selectName?: string | null) {
	templates.value = await fetchTemplates();
	const pick = templates.value.find((t) => t.name === selectName);
	if (pick) load(pick);
}

const confirmState = reactive({ open: false, title: "", message: "", action: null as null | (() => void) });

function askConfirm(title: string, message: string, action: () => void) {
	Object.assign(confirmState, { open: true, title, message, action });
}

function runConfirm() {
	confirmState.open = false;
	confirmState.action?.();
}

function guardDirty(action: () => void) {
	if (dirty.value)
		askConfirm(__("Discard changes?"), __("Your unsaved changes to this template will be lost."), action);
	else action();
}

function onPickTemplate(name: string | undefined) {
	const t = templates.value.find((x) => x.name === name);
	if (!t || t.name === current.value.name) return;
	guardDirty(() => load(t));
}

async function save() {
	if (isSaving.value) return;
	if (!current.value.template_name.trim()) {
		showError(__("Enter a template name first."));
		return;
	}
	isSaving.value = true;
	try {
		const name = await saveTemplate(current.value);
		await loadTemplates(name);
		showSuccess(__("Template saved"));
	} catch (err) {
		reportError(err);
	} finally {
		isSaving.value = false;
	}
}

const saveAsOpen = ref(false);
const helpOpen = ref(false);
const saveAsName = ref("");

function openSaveAs() {
	saveAsName.value = current.value.template_name ? `${current.value.template_name} ${__("Copy")}` : "";
	saveAsOpen.value = true;
}

async function saveAs() {
	const name = saveAsName.value.trim();
	if (!name || isSaving.value) return;
	isSaving.value = true;
	try {
		const copy: LabelTemplate = {
			...JSON.parse(JSON.stringify(current.value)),
			name: "",
			template_name: name,
			is_default: false,
			pos_profile: "",
		};
		const saved = await saveTemplate(copy);
		saveAsOpen.value = false;
		await loadTemplates(saved);
		showSuccess(__("Template saved"));
	} catch (err) {
		reportError(err);
	} finally {
		isSaving.value = false;
	}
}

async function removeTemplate() {
	const name = current.value.name;
	if (!name) return;
	try {
		await deleteTemplate(name);
		showSuccess(__("Template deleted"));
		await loadTemplates();
		if (templates.value.length) load(templates.value[0]);
		else newDesign();
	} catch (err) {
		reportError(err);
	}
}

function goBack() {
	guardDirty(() =>
		router.push({
			path: "/barcode-print",
			query: current.value.name ? { template: current.value.name } : {},
		}),
	);
}

const SAMPLE: LabelRecord = {
	item_code: "ITEM-0001",
	qty: 1,
	values: {
		item_code: "ITEM-0001",
		item_name: "Sample Item Name",
		barcode: "9999999900105",
		barcode_type: "EAN",
		price: "280",
		price_raw: 280,
		currency: "PKR",
		currency_symbol: "Rs",
		uom: "Nos",
		print_date: new Date().toLocaleDateString(userLocale()),
	},
	images: {},
};

const previewQuery = ref("");
const previewResults = ref<SearchItem[]>([]);
const showPreviewResults = ref(false);
const previewItem = ref<SearchItem | null>(null);
const previewData = ref<LabelRecord | null>(null);
const previewLoading = ref(false);
const previewRecord = computed<LabelRecord>(() => previewData.value ?? SAMPLE);
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let previewTimer: ReturnType<typeof setTimeout> | null = null;
let previewSeq = 0;

function onPreviewSearch() {
	if (searchTimer) clearTimeout(searchTimer);
	searchTimer = setTimeout(async () => {
		const query = previewQuery.value.trim();
		if (!query) {
			previewResults.value = [];
			return;
		}
		try {
			const res = await call<{ items: SearchItem[] }>(
				"xpos.x_pos.api.barcode_generator.search_items_for_barcode",
				{ query },
			);
			previewResults.value = res?.items ?? [];
			showPreviewResults.value = true;
		} catch {
			previewResults.value = [];
		}
	}, 250);
}

function hidePreviewResults() {
	setTimeout(() => (showPreviewResults.value = false), 150);
}

function pickPreviewItem(it: SearchItem) {
	previewItem.value = it;
	previewQuery.value = it.item_name;
	showPreviewResults.value = false;
	refreshPreview();
}

function refreshPreview() {
	if (previewTimer) clearTimeout(previewTimer);
	if (!previewItem.value) return;
	previewTimer = setTimeout(async () => {
		const seq = ++previewSeq;
		previewLoading.value = true;
		try {
			const data = await fetchLabelData(
				{ ...current.value, name: "" },
				[{ item_code: previewItem.value!.item_code, qty: 1 }],
				posStore.profileName,
			);
			if (seq !== previewSeq) return;
			previewData.value = data.labels[0] ?? null;
			warnings.value = data.warnings;
		} catch (err) {
			if (seq === previewSeq) reportError(err);
		} finally {
			if (seq === previewSeq) previewLoading.value = false;
		}
	}, 400);
}

watch(
	() =>
		JSON.stringify([
			current.value.elements.map((e) => [e.id, e.type, e.w, e.h, e.rotation, e.content, e.barcode]),
			current.value.dpi,
			current.value.label_width,
			current.value.label_height,
			current.value.price_list,
			current.value.price_decimals,
			current.value.show_currency_symbol,
		]),
	() => refreshPreview(),
);

const rowPreview = computed(() => {
	const t = current.value;
	const rw = rollWidth(t);
	const h = t.label_height;
	const scale = 4;
	const inner = renderLabelInner(t.elements, {
		template: t,
		record: previewRecord.value,
		showPlaceholders: false,
	});
	const labels = Array.from({ length: t.columns }, (_, col) => {
		const o = columnOrigin(t, col);
		const plain = columnOrigin({ ...t, offset_x: 0, offset_y: 0 }, col);
		return (
			`<rect x="${plain.x}" y="0" width="${t.label_width}" height="${h}" rx="1" fill="#fff" stroke="#cbd5e1" stroke-width="0.15"/>` +
			`<g transform="translate(${o.x} ${o.y})">${inner}</g>`
		);
	}).join("");
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" width="${rw * scale}" height="${h * scale}" viewBox="0 0 ${rw} ${h}" shape-rendering="crispEdges">` +
		`<rect width="${rw}" height="${h}" fill="#e2e8f0"/>${labels}</svg>`
	);
});

function templateForPrint(): LabelTemplate {
	return dirty.value ? { ...current.value, name: "" } : current.value;
}

async function runPrint(fn: () => Promise<{ labels: number; warnings: string[] }>) {
	if (current.value.output_mode === "TSPL" && current.value.transport === "Network" && dirty.value) {
		showError(__("Save the template before printing to a network printer."));
		return;
	}
	isPrinting.value = true;
	try {
		const result = await fn();
		warnings.value = result.warnings;
		if (current.value.output_mode === "TSPL")
			showSuccess(__("{0} label(s) sent to the printer", [String(result.labels)]));
	} catch (err) {
		reportError(err);
	} finally {
		isPrinting.value = false;
	}
}

function printTest() {
	if (!previewItem.value) return;
	const t = templateForPrint();
	runPrint(() =>
		printWithTemplate(t, [{ item_code: previewItem.value!.item_code, qty: t.columns }], {
			posProfile: posStore.profileName,
		}),
	);
}

function printCalibration() {
	runPrint(() =>
		printWithTemplate(templateForPrint(), [], { calibration: true, posProfile: posStore.profileName }),
	);
}

async function chooseUsb() {
	try {
		const name = await chooseUsbPrinter();
		showSuccess(__("USB printer selected: {0}", [name]));
	} catch (err) {
		if (err instanceof Error && err.name !== "NotFoundError") showError(err.message);
	}
}

onMounted(async () => {
	window.addEventListener("keydown", onKeydown, true);
	try {
		fields.value = await fetchLabelFields();
		const wanted =
			(route.query.template as string) ||
			(await fetchDefaultTemplateName(posStore.profileName)) ||
			undefined;
		await loadTemplates(wanted);
		if (!current.value.name) {
			if (templates.value.length) load(templates.value[0]);
			else newDesign();
		}
	} catch (err) {
		reportError(err);
	}
});

onBeforeUnmount(() => {
	window.removeEventListener("keydown", onKeydown, true);
	if (searchTimer) clearTimeout(searchTimer);
	if (previewTimer) clearTimeout(previewTimer);
});
</script>
