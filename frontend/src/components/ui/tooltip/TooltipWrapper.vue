<script setup lang="ts">
import { ref } from "vue";
import { TooltipArrow, TooltipProvider, TooltipRoot, TooltipTrigger } from "radix-vue";
import TooltipContent from "./TooltipContent.vue";

withDefaults(
	defineProps<{
		content: string | number;
		side?: "top" | "right" | "bottom" | "left";
		delayDuration?: number;
		skipDelayDuration?: number;
	}>(),
	{
		side: "bottom",
		delayDuration: 200,
		skipDelayDuration: 100,
	},
);

const hovered = ref(false);
const open = ref(false);

function onOpenChange(value: boolean) {
	open.value = value && hovered.value;
}

function onPointerLeave() {
	hovered.value = false;
	open.value = false;
}
</script>

<template>
	<TooltipProvider :delay-duration="delayDuration" :skip-delay-duration="skipDelayDuration">
		<TooltipRoot :open="open" @update:open="onOpenChange">
			<TooltipTrigger
				as-child
				@pointerenter="hovered = $event.pointerType === 'mouse' || $event.pointerType === 'pen'"
				@pointerleave="onPointerLeave"
			>
				<slot />
			</TooltipTrigger>
			<TooltipContent :side="side">
				{{ content }}
				<TooltipArrow class="fill-gray-900" :width="8" :height="5" />
			</TooltipContent>
		</TooltipRoot>
	</TooltipProvider>
</template>
