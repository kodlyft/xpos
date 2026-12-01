<template>
	<div
		class="inline-block select-none touch-none"
		:style="{ width: `${outerW * zoom}px`, height: `${outerH * zoom}px` }"
	>
		<svg
			ref="svgRef"
			xmlns="http://www.w3.org/2000/svg"
			:width="outerW * zoom"
			:height="outerH * zoom"
			:viewBox="`${-PAD} ${-PAD} ${outerW} ${outerH}`"
			class="block"
			@pointerdown.self="startMarquee"
		>
			<g class="text-muted-foreground" fill="currentColor" stroke="currentColor" pointer-events="none">
				<template v-for="t in xTicks" :key="`x${t}`">
					<line :x1="t" :x2="t" :y1="t % 5 === 0 ? -2.2 : -1.2" y2="-0.4" stroke-width="0.08" />
					<text
						v-if="t % 5 === 0"
						:x="t + 0.3"
						y="-1.6"
						font-size="1.4"
						stroke="none"
						font-family="Arial, sans-serif"
					>
						{{ t }}
					</text>
				</template>
				<template v-for="t in yTicks" :key="`y${t}`">
					<line :y1="t" :y2="t" :x1="t % 5 === 0 ? -2.2 : -1.2" x2="-0.4" stroke-width="0.08" />
					<text
						v-if="t % 5 === 0 && t > 0"
						:y="t - 0.3"
						x="-3.6"
						font-size="1.4"
						stroke="none"
						font-family="Arial, sans-serif"
					>
						{{ t }}
					</text>
				</template>
			</g>

			<rect
				x="0"
				y="0"
				:width="template.label_width"
				:height="template.label_height"
				rx="1"
				fill="#fff"
				stroke="#94a3b8"
				stroke-width="0.15"
				data-testid="label-stock"
				@pointerdown="startMarquee"
			/>
			<g v-if="showGrid" pointer-events="none">
				<line
					v-for="gx in gridX"
					:key="`gx${gx}`"
					:x1="gx"
					:x2="gx"
					y1="0"
					:y2="template.label_height"
					stroke="#e2e8f0"
					stroke-width="0.05"
				/>
				<line
					v-for="gy in gridY"
					:key="`gy${gy}`"
					:y1="gy"
					:y2="gy"
					x1="0"
					:x2="template.label_width"
					stroke="#e2e8f0"
					stroke-width="0.05"
				/>
			</g>

			<g pointer-events="none" v-html="labelInner" />

			<rect
				v-for="el in template.elements"
				:key="el.id"
				:x="el.x"
				:y="el.y"
				:width="Math.max(el.w, 0.4)"
				:height="Math.max(el.h, 0.4)"
				fill="transparent"
				:style="{ stroke: isSelected(el.id) ? PRIMARY : PRIMARY_SOFT }"
				:stroke-width="isSelected(el.id) ? 0.2 : 0.1"
				:stroke-dasharray="isSelected(el.id) ? undefined : '0.6 0.4'"
				class="cursor-move"
				data-testid="label-element"
				:data-id="el.id"
				:data-selected="isSelected(el.id)"
				@pointerdown.stop="onElementDown($event, el)"
			/>

			<rect
				v-if="groupBox"
				:x="groupBox.x - 0.3"
				:y="groupBox.y - 0.3"
				:width="groupBox.w + 0.6"
				:height="groupBox.h + 0.6"
				fill="none"
				:style="{ stroke: PRIMARY }"
				stroke-width="0.12"
				stroke-dasharray="0.8 0.5"
				pointer-events="none"
			/>

			<g v-if="single">
				<rect
					v-for="hnd in handles"
					:key="hnd.mode"
					:x="hnd.x - HANDLE / 2"
					:y="hnd.y - HANDLE / 2"
					:width="HANDLE"
					:height="HANDLE"
					fill="#fff"
					:style="{ stroke: PRIMARY, cursor: hnd.cursor }"
					stroke-width="0.15"
					@pointerdown.stop="startResize($event, single!, hnd.mode)"
				/>
			</g>

			<rect
				v-if="marquee"
				:x="Math.min(marquee.x0, marquee.x1)"
				:y="Math.min(marquee.y0, marquee.y1)"
				:width="Math.abs(marquee.x1 - marquee.x0)"
				:height="Math.abs(marquee.y1 - marquee.y0)"
				:style="{ fill: PRIMARY_FILL, stroke: PRIMARY }"
				stroke-width="0.1"
				pointer-events="none"
			/>
		</svg>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { renderLabelInner } from "@/services/labels/renderLabel";
import type { ElementPatch, LabelElement, LabelRecord, LabelTemplate } from "@/services/labels/types";

type ResizeMode = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const props = defineProps<{
	template: LabelTemplate;
	record: LabelRecord | null;
	selectedIds: string[];
	zoom: number;
	snap: number;
	showGrid: boolean;
}>();

const emit = defineEmits<{
	(e: "select", ids: string[]): void;
	(e: "update", patches: ElementPatch[]): void;
	(e: "commit"): void;
}>();

const PAD = 4;
const HANDLE = 1;
const MIN_SIZE = 0.5;
const PRIMARY = "hsl(var(--primary))";
const PRIMARY_SOFT = "hsl(var(--primary) / 0.45)";
const PRIMARY_FILL = "hsl(var(--primary) / 0.08)";

const svgRef = ref<SVGSVGElement | null>(null);
const marquee = ref<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

const outerW = computed(() => props.template.label_width + PAD * 2);
const outerH = computed(() => props.template.label_height + PAD * 2);

const xTicks = computed(() =>
	Array.from({ length: Math.floor(props.template.label_width) + 1 }, (_, i) => i),
);
const yTicks = computed(() =>
	Array.from({ length: Math.floor(props.template.label_height) + 1 }, (_, i) => i),
);
const gridStep = computed(() => (props.snap >= 0.5 ? props.snap : 1));
const gridX = computed(() => steps(props.template.label_width));
const gridY = computed(() => steps(props.template.label_height));

function steps(limit: number): number[] {
	const out: number[] = [];
	for (let v = gridStep.value; v < limit; v += gridStep.value) out.push(+v.toFixed(3));
	return out;
}

const labelInner = computed(() =>
	renderLabelInner(props.template.elements, {
		template: props.template,
		record: props.record,
		showPlaceholders: true,
	}),
);

const selection = computed(() => props.template.elements.filter((e) => props.selectedIds.includes(e.id)));
const single = computed(() => (selection.value.length === 1 ? selection.value[0] : null));
const groupBox = computed(() => (selection.value.length > 1 ? bounds(selection.value) : null));

function isSelected(id: string): boolean {
	return props.selectedIds.includes(id);
}

function bounds(els: LabelElement[]) {
	const x = Math.min(...els.map((e) => e.x));
	const y = Math.min(...els.map((e) => e.y));
	const x2 = Math.max(...els.map((e) => e.x + e.w));
	const y2 = Math.max(...els.map((e) => e.y + e.h));
	return { x, y, w: x2 - x, h: y2 - y };
}

const handles = computed(() => {
	const el = single.value;
	if (!el) return [];
	const { x, y, w, h } = el;
	return [
		{ mode: "nw" as ResizeMode, x, y, cursor: "nwse-resize" },
		{ mode: "n" as ResizeMode, x: x + w / 2, y, cursor: "ns-resize" },
		{ mode: "ne" as ResizeMode, x: x + w, y, cursor: "nesw-resize" },
		{ mode: "e" as ResizeMode, x: x + w, y: y + h / 2, cursor: "ew-resize" },
		{ mode: "se" as ResizeMode, x: x + w, y: y + h, cursor: "nwse-resize" },
		{ mode: "s" as ResizeMode, x: x + w / 2, y: y + h, cursor: "ns-resize" },
		{ mode: "sw" as ResizeMode, x, y: y + h, cursor: "nesw-resize" },
		{ mode: "w" as ResizeMode, x, y: y + h / 2, cursor: "ew-resize" },
	];
});

function snapTo(v: number): number {
	if (!props.snap) return Math.round(v * 100) / 100;
	return Math.round(Math.round(v / props.snap) * props.snap * 1000) / 1000;
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

function round3(v: number): number {
	return Math.round(v * 1000) / 1000;
}

function toMm(ev: PointerEvent): { x: number; y: number } {
	const rect = svgRef.value!.getBoundingClientRect();
	return { x: (ev.clientX - rect.left) / props.zoom - PAD, y: (ev.clientY - rect.top) / props.zoom - PAD };
}

function isAdditive(ev: PointerEvent | MouseEvent): boolean {
	return ev.shiftKey || ev.ctrlKey || ev.metaKey;
}

function track(onMove: (e: PointerEvent) => void, onUp: (e: PointerEvent) => void) {
	const up = (e: PointerEvent) => {
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", up);
		onUp(e);
	};
	window.addEventListener("pointermove", onMove);
	window.addEventListener("pointerup", up);
}

function onElementDown(ev: PointerEvent, el: LabelElement) {
	if (ev.button !== 0) return;
	if (isAdditive(ev)) {
		emit(
			"select",
			isSelected(el.id)
				? props.selectedIds.filter((id) => id !== el.id)
				: [...props.selectedIds, el.id],
		);
		return;
	}
	const wasSelected = isSelected(el.id);
	const ids = wasSelected ? props.selectedIds : [el.id];
	if (!wasSelected) emit("select", ids);
	startMove(ev, el, ids);
}

function startMove(ev: PointerEvent, anchor: LabelElement, ids: string[]) {
	const moving = props.template.elements.filter((e) => ids.includes(e.id));
	const origin = moving.map((e) => ({ id: e.id, x: e.x, y: e.y }));
	const box = bounds(moving);
	const start = { px: ev.clientX, py: ev.clientY, ax: anchor.x, ay: anchor.y };
	const W = props.template.label_width;
	const H = props.template.label_height;
	let moved = false;

	track(
		(e) => {
			const rawX = (e.clientX - start.px) / props.zoom;
			const rawY = (e.clientY - start.py) / props.zoom;
			if (!moved && Math.abs(rawX) < 0.05 && Math.abs(rawY) < 0.05) return;
			moved = true;
			const dx = clamp(snapTo(start.ax + rawX) - start.ax, -box.x, W - box.x - box.w);
			const dy = clamp(snapTo(start.ay + rawY) - start.ay, -box.y, H - box.y - box.h);
			emit(
				"update",
				origin.map((o) => ({ id: o.id, patch: { x: round3(o.x + dx), y: round3(o.y + dy) } })),
			);
		},
		() => {
			if (moved) emit("commit");
			else if (ids.length > 1) emit("select", [anchor.id]);
		},
	);
}

function startResize(ev: PointerEvent, el: LabelElement, mode: ResizeMode) {
	if (ev.button !== 0) return;
	const start = { px: ev.clientX, py: ev.clientY, x: el.x, y: el.y, w: el.w, h: el.h };
	const W = props.template.label_width;
	const H = props.template.label_height;
	let moved = false;

	track(
		(e) => {
			const dx = (e.clientX - start.px) / props.zoom;
			const dy = (e.clientY - start.py) / props.zoom;
			if (!moved && Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return;
			moved = true;
			let { x, y, w, h } = start;
			if (mode.includes("e"))
				w = clamp(snapTo(start.x + start.w + dx) - start.x, MIN_SIZE, W - start.x);
			if (mode.includes("s"))
				h = clamp(snapTo(start.y + start.h + dy) - start.y, MIN_SIZE, H - start.y);
			if (mode.includes("w")) {
				x = clamp(snapTo(start.x + dx), 0, start.x + start.w - MIN_SIZE);
				w = start.x + start.w - x;
			}
			if (mode.includes("n")) {
				y = clamp(snapTo(start.y + dy), 0, start.y + start.h - MIN_SIZE);
				h = start.y + start.h - y;
			}
			emit("update", [
				{ id: el.id, patch: { x: round3(x), y: round3(y), w: round3(w), h: round3(h) } },
			]);
		},
		() => {
			if (moved) emit("commit");
		},
	);
}

function startMarquee(ev: PointerEvent) {
	if (ev.button !== 0) return;
	const additive = isAdditive(ev);
	const base = additive ? [...props.selectedIds] : [];
	const p = toMm(ev);
	marquee.value = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };

	track(
		(e) => {
			if (!marquee.value) return;
			const q = toMm(e);
			marquee.value = { ...marquee.value, x1: q.x, y1: q.y };
			const m = marquee.value;
			const left = Math.min(m.x0, m.x1);
			const right = Math.max(m.x0, m.x1);
			const top = Math.min(m.y0, m.y1);
			const bottom = Math.max(m.y0, m.y1);
			const hit = props.template.elements
				.filter((el) => el.x < right && el.x + el.w > left && el.y < bottom && el.y + el.h > top)
				.map((el) => el.id);
			emit("select", [...new Set([...base, ...hit])]);
		},
		() => {
			const m = marquee.value;
			marquee.value = null;
			if (m && Math.abs(m.x1 - m.x0) < 0.2 && Math.abs(m.y1 - m.y0) < 0.2 && !additive)
				emit("select", []);
		},
	);
}
</script>
