<template>
	<div class="flex h-full flex-col overflow-hidden">
		<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:flex-row lg:overflow-hidden">
			<section
				class="flex max-h-[70vh] min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/50 shadow-raised lg:max-h-none lg:w-120 lg:flex-none"
			>
				<div class="shrink-0 space-y-3 p-3 pb-2">
					<div
						class="relative flex h-12 items-center rounded-xl border border-border bg-card shadow-inset transition-[border-color,box-shadow] duration-fast focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/12"
					>
						<Search
							class="pointer-events-none absolute inset-s-3.5 size-5 text-muted-foreground"
							aria-hidden="true"
						/>
						<input
							ref="searchInput"
							v-model="searchQuery"
							type="text"
							autocomplete="off"
							enterkeyhint="search"
							:placeholder="__('Search items by name, code, or barcode...')"
							:aria-label="__('Search items by name, code, or barcode...')"
							class="h-full w-full min-w-0 bg-transparent ps-11 pe-12 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
							@input="onSearch"
							@keydown.enter.prevent="onSearchEnter"
						/>
						<div class="absolute inset-e-1.5 flex items-center">
							<button
								v-if="searchQuery"
								type="button"
								class="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
								:aria-label="__('Clear search')"
								@click="clearSearch"
							>
								<X class="size-4" />
							</button>
						</div>
					</div>

					<div
						class="space-y-2 rounded-2xl border border-border bg-surface-raised p-3 shadow-raised"
					>
						<div class="flex items-center justify-between gap-2">
							<label class="text-xs font-semibold text-muted-foreground">
								{{ __("Label Template") }}
							</label>
							<button
								type="button"
								class="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
								@click="openDesigner(selectedTemplate?.name)"
							>
								<PenTool class="size-3.5" aria-hidden="true" />
								{{ selectedTemplate ? __("Edit in Designer") : __("Open Designer") }}
							</button>
						</div>
						<Select
							v-model="selectedTemplateName"
							:items="templateOptions"
							:placeholder="templates.length ? __('Choose a template') : __('No templates yet')"
							:disabled="templates.length === 0"
							:aria-label="__('Label Template')"
						/>
						<template v-if="selectedTemplate">
							<div class="space-y-0.5 text-xs text-muted-foreground">
								<p class="tabular-nums">
									{{ selectedTemplate.label_width }} x
									{{ selectedTemplate.label_height }} mm, {{ selectedTemplate.columns }}
									{{ __("across") }}, {{ selectedTemplate.dpi }} dpi
								</p>
								<p v-if="selectedTemplate.output_mode === 'HTML'">
									{{ __("Printer paper") }}:
									<span class="font-mono tabular-nums"
										>{{ paperSize.width }} x {{ paperSize.height }} mm</span
									>,
									{{
										selectedTemplate.html_media === "Continuous"
											? __("continuous media")
											: __("labels with gaps, gap {0} mm", [selectedTemplate.row_gap])
									}}
								</p>
								<p v-else>TSPL, {{ transportLabel }}</p>
							</div>
							<div
								class="flex justify-center rounded-xl border border-border bg-surface-sunken p-2 shadow-inset"
								v-html="templatePreview"
							/>
							<div class="grid grid-cols-2 gap-2">
								<Button
									variant="outline"
									class="h-9 rounded-lg text-xs"
									:disabled="isPrinting"
									@click="printCalibration"
								>
									<Crosshair class="size-4" />
									{{ __("Calibration Strip") }}
								</Button>
								<Button
									variant="outline"
									class="h-9 rounded-lg text-xs"
									@click="helpOpen = true"
								>
									<CircleHelp class="size-4" />
									{{ __("Printer Setup Help") }}
								</Button>
							</div>
						</template>
					</div>
				</div>

				<div class="min-h-40 flex-1 overflow-y-auto px-3 pb-3 xpos-scrollbar">
					<div v-if="isSearching" class="flex items-center justify-center py-8">
						<div
							class="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent"
						></div>
					</div>
					<div
						v-else-if="searchResults.length === 0"
						class="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-muted-foreground"
					>
						<Package class="size-8 opacity-40" aria-hidden="true" />
						{{
							searchQuery ? __("No items found") : __("Search for items to add barcode labels")
						}}
					</div>
					<div v-else class="overflow-hidden rounded-xl border-t border-border">
						<button
							v-for="item in searchResults"
							:key="item.item_code"
							type="button"
							class="group flex min-h-12 w-full min-w-0 items-center gap-3 border-x border-b border-x-border border-b-border/70 bg-card px-3 py-1.5 text-start transition-colors duration-fast hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
							@click="addItem(item)"
						>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-semibold text-foreground" dir="auto">
									{{ item.item_name }}
								</span>
								<span
									class="block truncate font-mono text-[0.6875rem] leading-4 text-muted-foreground"
								>
									{{ item.item_code }}
								</span>
							</span>
							<span
								v-if="item.barcodes && item.barcodes.length === 1"
								class="shrink-0 font-mono text-xs text-muted-foreground"
							>
								{{ item.barcodes[0].barcode }}
							</span>
							<span
								v-else-if="item.barcodes && item.barcodes.length > 1"
								class="shrink-0 text-xs text-muted-foreground"
							>
								{{ item.barcodes.length }} {{ __("barcodes") }}
							</span>
							<Plus class="size-4 shrink-0 text-primary" aria-hidden="true" />
						</button>
					</div>
				</div>
			</section>

			<section
				class="flex min-h-80 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card/50 shadow-raised lg:min-h-0"
			>
				<div class="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
					<h2 class="flex min-w-0 items-center gap-2 text-lg font-bold text-foreground">
						<Barcode class="size-5 shrink-0 text-primary" aria-hidden="true" />
						<span class="truncate">{{ __("Barcode Printer") }}</span>
					</h2>
					<span
						v-if="items.length"
						class="shrink-0 rounded-lg border border-border bg-surface-sunken px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums"
					>
						{{ items.length }} {{ __("item(s)") }}, {{ totalLabels }} {{ __("label(s)") }}
					</span>
				</div>

				<div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3 xpos-scrollbar">
					<div
						v-if="items.length === 0"
						class="flex h-full flex-col items-center justify-center text-muted-foreground"
					>
						<Barcode class="mb-4 size-16 opacity-30" aria-hidden="true" />
						<p class="text-base font-medium">{{ __("No items selected") }}</p>
						<p class="mt-1 text-sm">{{ __("Search and add items from the left panel") }}</p>
					</div>

					<div v-else class="overflow-hidden rounded-xl border-t border-border">
						<div
							v-for="(item, idx) in items"
							:key="idx"
							class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-x border-b border-x-border border-b-border/70 bg-card px-3 py-2 transition-colors duration-fast hover:bg-surface-hover"
						>
							<div class="min-w-40 flex-1">
								<div class="truncate text-sm font-semibold text-foreground" dir="auto">
									{{ item.item_name }}
								</div>
								<div
									class="truncate font-mono text-[0.6875rem] leading-4 text-muted-foreground"
								>
									{{ item.item_code }}
								</div>
							</div>
							<div class="w-full sm:w-52">
								<Select
									v-if="item.barcodes.length"
									:model-value="item.selectedBarcode || ITEM_CODE_VALUE"
									:items="barcodeOptions(item)"
									:aria-label="__('Barcode')"
									class="font-mono text-xs"
									@update:model-value="
										item.selectedBarcode =
											$event === ITEM_CODE_VALUE ? '' : ($event ?? '')
									"
								/>
								<span v-else class="font-mono text-xs text-muted-foreground">
									{{ item.item_code }}
								</span>
							</div>
							<div
								class="flex shrink-0 items-center gap-0.5 rounded-xl border border-border bg-surface-sunken p-0.5 shadow-inset"
							>
								<button
									type="button"
									class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
									:aria-label="__('Decrease quantity')"
									@click="decrementQty(idx)"
								>
									<Minus class="size-3.5" />
								</button>
								<NumberInput
									:allow-decimal="false"
									v-model="item.qty"
									:min="1"
									class="h-8 w-12 bg-transparent text-center text-sm font-semibold tabular-nums focus:outline-none"
								/>
								<button
									type="button"
									class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
									:aria-label="__('Increase quantity')"
									@click="incrementQty(idx)"
								>
									<Plus class="size-3.5" />
								</button>
							</div>
							<button
								type="button"
								class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
								:aria-label="__('Remove')"
								@click="removeItem(idx)"
							>
								<X class="size-4" />
							</button>
						</div>
					</div>
				</div>

				<div class="flex shrink-0 items-center gap-2 border-t border-border p-3">
					<Button
						variant="outline"
						class="h-12 rounded-xl"
						:disabled="items.length === 0"
						@click="clearAll"
					>
						<Trash2 class="size-4" />
						{{ __("Clear All") }}
					</Button>
					<Button
						class="h-12 flex-1 rounded-xl text-base font-semibold shadow-primary"
						:disabled="items.length === 0 || isPrinting || !selectedTemplate"
						@click="printLabels"
					>
						<Printer class="size-4.5" />
						{{ isPrinting ? __("Generating...") : __("Print Labels") }}
					</Button>
				</div>
			</section>
		</div>
		<LabelPrinterHelp v-model:open="helpOpen" :template="selectedTemplate" />
	</div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { call, showError, showSuccess } from "@/services/api";
import { Button } from "@/components/ui/button";
import { __ } from "@/lib/translate";
import {
	Search,
	Plus,
	Minus,
	X,
	Printer,
	Trash2,
	Barcode,
	Package,
	PenTool,
	Crosshair,
	CircleHelp,
} from "lucide-vue-next";
import { Select } from "@/components/ui/select";
import { NumberInput } from "@/components/ui/number-input";
import LabelPrinterHelp from "@/components/labels/LabelPrinterHelp.vue";
import { usePosStore } from "@/stores/posStore";
import { fetchDefaultTemplateName, fetchTemplates } from "@/services/labels/api";
import { driverPaperSize, renderLabelSvg } from "@/services/labels/renderLabel";
import { printWithTemplate } from "@/services/labels/transports";
import type { LabelRecord, LabelTemplate, PrintItem } from "@/services/labels/types";

interface ItemBarcode {
	barcode: string;
	barcode_type?: string;
	uom?: string;
}

interface BarcodeItem {
	item_code: string;
	item_name: string;
	barcodes: ItemBarcode[];
	selectedBarcode: string;
	qty: number;
}

interface SearchResult {
	item_code: string;
	item_name: string;
	barcodes?: ItemBarcode[];
}

const ITEM_CODE_VALUE = "__item_code__";
const TEMPLATE_KEY = "xpos-barcode-label-template";

function barcodeOptions(item: BarcodeItem) {
	return [
		...item.barcodes.map((bc) => ({
			label: bc.barcode_type ? `${bc.barcode} (${bc.barcode_type})` : bc.barcode,
			value: bc.barcode,
		})),
		{ label: `${item.item_code} (${__("Item Code")})`, value: ITEM_CODE_VALUE },
	];
}

const route = useRoute();
const router = useRouter();
const posStore = usePosStore();

const searchInput = ref<HTMLInputElement | null>(null);
const searchQuery = ref("");
const searchResults = ref<SearchResult[]>([]);
const isSearching = ref(false);
const isPrinting = ref(false);
const helpOpen = ref(false);
const items = ref<BarcodeItem[]>([]);
const templates = ref<LabelTemplate[]>([]);
const selectedTemplateName = ref("");

let searchTimeout: ReturnType<typeof setTimeout> | null = null;

const totalLabels = computed(() => items.value.reduce((sum, item) => sum + (item.qty || 1), 0));
const selectedTemplate = computed(
	() => templates.value.find((t) => t.name === selectedTemplateName.value) ?? null,
);
const templateOptions = computed(() =>
	templates.value.map((t) => ({
		label: t.is_default ? `${t.template_name} (${__("default")})` : t.template_name,
		value: t.name,
	})),
);

const paperSize = computed(() => {
	if (!selectedTemplate.value) return { width: 0, height: 0 };
	const p = driverPaperSize(selectedTemplate.value);
	return { width: +p.width.toFixed(2), height: +p.height.toFixed(2) };
});

const transportLabel = computed(() => {
	const t = selectedTemplate.value;
	if (!t) return "";
	if (t.transport === "Network") return `${__("Network")} ${t.printer_ip || ""}`.trim();
	return __("USB (WebUSB)");
});

const templatePreview = computed(() => {
	const t = selectedTemplate.value;
	if (!t) return "";
	const first = items.value[0];
	const record: LabelRecord = {
		item_code: first?.item_code ?? "ITEM-0001",
		qty: 1,
		values: {
			item_code: first?.item_code ?? "ITEM-0001",
			item_name: first?.item_name ?? "Sample Item Name",
			barcode: first?.selectedBarcode || first?.item_code || "9999999900105",
			price: "280",
		},
		images: {},
	};
	const scale = Math.min(220 / t.label_width, 140 / t.label_height);
	return renderLabelSvg(
		t,
		record,
		`style="width:${t.label_width * scale}px;height:${t.label_height * scale}px;background:#fff;border-radius:4px"`,
		true,
	);
});

watch(selectedTemplateName, (name) => {
	if (!name) return;
	try {
		localStorage.setItem(TEMPLATE_KEY, name);
	} catch {
		return;
	}
});

function rememberedTemplate(): string | undefined {
	try {
		return localStorage.getItem(TEMPLATE_KEY) || undefined;
	} catch {
		return undefined;
	}
}

async function loadTemplates() {
	try {
		templates.value = await fetchTemplates();
		const names = new Set(templates.value.map((t) => t.name));
		const fromRoute = route.query.template as string | undefined;
		const fallback = await fetchDefaultTemplateName(posStore.profileName);
		selectedTemplateName.value =
			[fromRoute, rememberedTemplate(), fallback, templates.value[0]?.name].find(
				(n) => n && names.has(n),
			) ?? "";
	} catch (err) {
		showError(
			err instanceof Error && err.message !== "__offline__"
				? err.message
				: __("Could not load label templates."),
		);
	}
}

onMounted(() => {
	nextTick(() => searchInput.value?.focus());
	loadTemplates();
});

function openDesigner(name?: string) {
	router.push({ path: "/label-designer", query: name ? { template: name } : {} });
}

function onSearch() {
	if (searchTimeout) clearTimeout(searchTimeout);
	searchTimeout = setTimeout(() => doSearch(), 300);
}

function onSearchEnter() {
	if (searchTimeout) clearTimeout(searchTimeout);
	doSearch();
}

async function doSearch() {
	const query = searchQuery.value.trim();
	if (!query) {
		searchResults.value = [];
		return;
	}
	isSearching.value = true;
	try {
		const result = await call<{ items: SearchResult[] }>(
			"xpos.x_pos.api.barcode_generator.search_items_for_barcode",
			{ query },
		);
		searchResults.value = result?.items || [];
	} catch {
		searchResults.value = [];
	} finally {
		isSearching.value = false;
	}
}

function addItem(item: SearchResult) {
	const existing = items.value.find((i) => i.item_code === item.item_code);
	if (existing) {
		existing.qty += 1;
		return;
	}
	const barcodes = item.barcodes || [];
	items.value.push({
		item_code: item.item_code,
		item_name: item.item_name,
		barcodes,
		selectedBarcode: barcodes.length ? barcodes[0].barcode : "",
		qty: 1,
	});
}

function selectedBarcodeType(item: BarcodeItem): string | undefined {
	const match = item.barcodes.find((b) => b.barcode === item.selectedBarcode);
	return match?.barcode_type || undefined;
}

function clearSearch() {
	searchQuery.value = "";
	searchResults.value = [];
	searchInput.value?.focus();
}

function removeItem(idx: number) {
	items.value.splice(idx, 1);
}

function incrementQty(idx: number) {
	items.value[idx].qty = Math.max(1, (items.value[idx].qty || 1) + 1);
}

function decrementQty(idx: number) {
	items.value[idx].qty = Math.max(1, (items.value[idx].qty || 1) - 1);
}

function clearAll() {
	items.value = [];
}

async function runPrint(printItems: PrintItem[], calibration = false) {
	const template = selectedTemplate.value;
	if (!template) {
		showError(__("Choose a label template first."));
		return;
	}
	isPrinting.value = true;
	try {
		const result = await printWithTemplate(template, printItems, {
			posProfile: posStore.profileName,
			calibration,
		});
		for (const w of result.warnings) showError(w);
		if (template.output_mode === "TSPL") {
			showSuccess(__("{0} label(s) sent to the printer", [String(result.labels)]));
		}
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		if (msg) showError(msg);
	} finally {
		isPrinting.value = false;
	}
}

function printLabels() {
	if (items.value.length === 0) return;
	runPrint(
		items.value.map((i) => ({
			item_code: i.item_code,
			barcode: i.selectedBarcode || undefined,
			barcode_type: selectedBarcodeType(i),
			qty: Math.max(Number(i.qty) || 1, 1),
		})),
	);
}

function printCalibration() {
	runPrint([], true);
}
</script>
