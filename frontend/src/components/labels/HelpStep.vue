<template>
	<section class="flex gap-3">
		<span
			class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
		>
			{{ n }}
		</span>
		<div class="min-w-0 flex-1 space-y-1.5">
			<h4 class="font-semibold">{{ title }}</h4>
			<slot />
		</div>
	</section>
</template>

<script setup lang="ts">
defineProps<{ n: number; title: string }>();
</script>
