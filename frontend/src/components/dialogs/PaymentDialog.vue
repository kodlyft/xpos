<template>
	<Dialog
		:open="cartStore.showPaymentDialog"
		@update:open="
			(val: boolean) => {
				if (!val) close();
			}
		"
	>
		<DialogContent class="max-w-4xl h-[calc(100vh-2rem)] flex flex-col p-0 gap-0" :hide-close="true">
			<DialogHeader
				class="shrink-0 flex-row items-center justify-between space-y-0 px-5 py-3 border-b border-border"
			>
				<div class="flex items-center gap-3">
					<div
						class="w-8 h-8 rounded-lg bg-linear-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-sm"
					>
						<Wallet class="w-4 h-4 text-white" />
					</div>
					<div>
						<DialogTitle class="text-base">
							{{ cartStore.isReturnMode ? __("Return Payment") : __("Payment") }}
						</DialogTitle>
						<DialogDescription class="text-xs">{{ cartStore.customerName }}</DialogDescription>
					</div>
				</div>
				<div class="flex items-center gap-2">
					<div
						v-if="customerBalance !== null && !cartStore.isReturnMode"
						class="hidden sm:flex items-center gap-2 text-[10px]"
					>
						<span
							v-if="customerBalance > 0"
							class="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-medium"
						>
							{{ __("Outstanding") }}: {{ money(customerBalance) }}
						</span>
						<span
							v-if="customerCreditLimit > 0"
							class="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 font-medium"
						>
							{{ __("Credit Limit") }}: {{ money(customerCreditLimit) }}
						</span>
					</div>
					<Badge v-if="cartStore.isReturnMode" variant="warning" class="text-[10px]">
						<RotateCcw class="w-3 h-3" /> {{ __("Return") }}
					</Badge>
					<kbd
						class="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted rounded border border-border"
						>Esc</kbd
					>
					<Button variant="ghost" size="icon-sm" @click="close" tabindex="-1">
						<X class="w-5 h-5" />
					</Button>
				</div>
			</DialogHeader>

			<div class="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
				<div class="flex-1 flex flex-col p-4 gap-3 min-w-0 overflow-y-auto xpos-scrollbar">
					<div
						class="rounded-xl border"
						:class="
							cartStore.isReturnMode
								? 'bg-amber-500/5 border-amber-500/10'
								: 'bg-primary/5 border-primary/10'
						"
					>
						<div class="text-center py-3">
							<p
								class="text-xs font-medium mb-0.5"
								:class="cartStore.isReturnMode ? 'text-amber-600' : 'text-primary/70'"
							>
								{{ cartStore.isReturnMode ? __("Refund Amount") : __("Amount Due") }}
							</p>
							<p
								class="text-3xl font-extrabold tabular-nums"
								:class="cartStore.isReturnMode ? 'text-amber-600' : 'text-primary'"
							>
								{{ money(amountDue) }}
							</p>
							<p
								v-if="cartStore.returnRefund?.loyalty"
								class="text-xs text-amber-600"
								data-testid="return-loyalty-back"
							>
								{{
									__("{0} goes back to the customer as loyalty points", [
										money(cartStore.returnRefund.loyalty),
									])
								}}
							</p>
							<p
								v-if="cartStore.returnRefund?.owed"
								class="text-xs text-amber-600"
								data-testid="return-owed-cleared"
							>
								{{
									__("{0} is taken off what the customer still owes", [
										money(cartStore.returnRefund.owed),
									])
								}}
							</p>
							<p
								v-if="cartStore.returnRefund?.kept"
								class="text-xs text-amber-600"
								data-testid="return-spent-points-kept"
							>
								{{
									__(
										"{0} is kept for loyalty points this sale earned and the customer already spent",
										[money(cartStore.returnRefund.kept)],
									)
								}}
							</p>
						</div>
						<div
							v-if="
								cartStore.calculatedTaxes.length > 0 ||
								cartStore.offerItemDiscountTotal > 0 ||
								cartStore.offerGrandTotalDiscountPct > 0 ||
								cartStore.appliedCoupon
							"
							class="px-4 pb-3 pt-1 border-t border-border/50"
						>
							<div class="flex items-center justify-between text-xs text-muted-foreground mb-1">
								<span>{{ __("Subtotal") }}</span>
								<span>{{ money(cartStore.subtotal) }}</span>
							</div>
							<div
								v-for="(tax, idx) in cartStore.calculatedTaxes"
								:key="idx"
								class="flex items-center justify-between text-xs text-muted-foreground"
							>
								<span class="flex items-center gap-1">
									{{ tax.description }}
									<span class="text-[10px]">({{ percent(tax.rate) }})</span>
									<span
										v-if="tax.included_in_print_rate"
										class="text-[9px] text-blue-500"
										>{{ __("incl.") }}</span
									>
								</span>
								<span :class="tax.included_in_print_rate ? 'text-blue-500' : ''">
									{{ formatTaxAmount(tax.amount, tax.included_in_print_rate, money) }}
								</span>
							</div>
							<div
								v-if="cartStore.offerItemDiscountTotal > 0"
								class="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400"
							>
								<span>{{ __("Offer Discount") }}</span>
								<span>-{{ money(cartStore.offerItemDiscountTotal) }}</span>
							</div>
							<div
								v-if="cartStore.offerGrandTotalDiscountPct > 0"
								class="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400"
							>
								<span
									>{{ __("Offer") }} ({{
										percent(cartStore.offerGrandTotalDiscountPct)
									}})</span
								>
								<span>-{{ money(paymentOfferGrandDiscount) }}</span>
							</div>
							<div
								v-if="cartStore.appliedCoupon"
								class="flex items-center justify-between text-xs text-violet-600 dark:text-violet-400"
							>
								<span
									>{{ __("Coupon") }}:
									{{
										cartStore.appliedCoupon.coupon_code || cartStore.appliedCoupon.name
									}}</span
								>
								<span class="text-[10px]">{{ __("Applied") }}</span>
							</div>
						</div>
					</div>

					<div>
						<div class="flex items-center justify-between mb-2">
							<h3 class="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
								{{ __("Method") }}
							</h3>
							<div class="flex items-center gap-1">
								<kbd
									class="px-1 py-0.5 text-[9px] font-mono text-muted-foreground bg-muted rounded border border-border"
									>&larr;</kbd
								>
								<kbd
									class="px-1 py-0.5 text-[9px] font-mono text-muted-foreground bg-muted rounded border border-border"
									>&rarr;</kbd
								>
							</div>
						</div>
						<div class="flex gap-2 flex-wrap">
							<button
								v-for="(method, idx) in availableMethods"
								:key="method.mode_of_payment"
								:ref="
									(el) => {
										if (el) methodRefs[idx] = el as HTMLButtonElement;
									}
								"
								data-testid="payment-method"
								:data-mode="method.mode_of_payment"
								@click="selectMethod(method.mode_of_payment)"
								@keydown.left.prevent="focusMethod(idx - 1)"
								@keydown.right.prevent="focusMethod(idx + 1)"
								@keydown.down.prevent="focusAmountInput"
								class="flex-1 min-w-20 p-2.5 rounded-xl border-2 text-center transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-ring"
								:class="
									selectedMethod === method.mode_of_payment
										? 'border-primary bg-primary/5 text-primary shadow-sm'
										: 'border-border bg-card text-muted-foreground hover:border-muted-foreground/30'
								"
							>
								<div class="text-lg mb-0.5">
									<component
										:is="getMethodIcon(method.mode_of_payment)"
										class="w-5 h-5 mx-auto"
									/>
								</div>
								<p class="text-[11px] font-medium truncate">
									{{ __(method.mode_of_payment) }}
								</p>
							</button>
						</div>

						<div v-if="canRedeemGiftCards" class="mt-2" data-testid="gift-card-tender">
							<p v-if="!offlineStore.isOnline" class="text-xs text-muted-foreground">
								{{ __("Gift cards need a live connection.") }}
							</p>
							<div v-else-if="showGiftInput" class="flex gap-2">
								<input
									ref="giftCodeRef"
									v-model="giftCodeInput"
									data-testid="gift-card-code"
									autocomplete="off"
									class="flex-1 h-9 rounded-md border border-input bg-background px-3 text-sm font-mono uppercase"
									:placeholder="__('Gift card code')"
									@keydown.enter.stop.prevent="applyGiftCard"
									@keydown.esc.stop.prevent="showGiftInput = false"
								/>
								<Button
									size="sm"
									:disabled="checkingGift || !giftCodeInput.trim()"
									@click="applyGiftCard"
								>
									<Loader2 v-if="checkingGift" class="w-4 h-4 animate-spin" />
									{{ __("Apply") }}
								</Button>
							</div>
							<Button v-else variant="outline" size="sm" class="w-full" @click="openGiftInput">
								<Gift class="w-4 h-4" />
								{{ __("Pay with Gift Card") }}
							</Button>
						</div>

						<div
							v-if="
								cartStore.isReturnMode &&
								posStore.giftCardMode &&
								cartStore.returnGiftCards.length
							"
							class="mt-2 space-y-1"
						>
							<Button
								v-for="card in cartStore.returnGiftCards"
								:key="card.gift_card"
								variant="outline"
								size="sm"
								class="w-full"
								:disabled="
									!offlineStore.isOnline ||
									splitPayments.some((leg) => leg.gift_card === card.gift_card)
								"
								@click="refundToGiftCard(card)"
							>
								<Gift class="w-4 h-4" />
								{{
									__("Refund to gift card {0} (up to {1})", [
										card.masked_code,
										money(card.amount),
									])
								}}
							</Button>
						</div>
					</div>

					<div>
						<div class="flex items-center justify-between mb-1.5">
							<label
								class="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
							>
								{{ __("Tendered") }}</label
							>
							<Button
								v-if="!isSplitPayment"
								variant="link"
								size="sm"
								class="text-xs h-auto p-0"
								@click="enableSplitPayment"
							>
								{{ __("Split Payment") }}
							</Button>
						</div>
						<NumberInput
							ref="amountInput"
							v-model="tenderedAmount"
							:min="0"
							:precision="selectedPrecision"
							class="text-center text-xl font-bold tracking-wider py-3"
							:select-on-focus="true"
							@keydown.enter.stop.prevent="handleAmountInputSubmit"
							@keydown.up.prevent="focusMethodByIndex"
							@keydown.down.prevent="focusFirstQuickAmount"
						/>

						<div v-if="selectedTakesReference" class="mt-2" data-testid="payment-reference">
							<input
								ref="referenceRef"
								v-model="referenceNo"
								autocomplete="off"
								maxlength="140"
								class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm font-mono"
								:placeholder="
									selectedNeedsReference
										? __('Transfer / reference number (required)')
										: __('Transfer / reference number')
								"
								@keydown.enter.stop.prevent="handleAmountInputSubmit"
							/>
						</div>

						<div v-if="selectedIsForeign" class="mt-1.5 space-y-1">
							<p v-if="selectedRateMissing" class="text-xs font-medium text-destructive">
								{{
									__("No exchange rate for {0}. Set today's rate before accepting it.", [
										selectedCurrency,
									])
								}}
							</p>
							<template v-else>
								<p class="text-xs text-muted-foreground">
									{{ formatWithSymbol(selectedCurrency, tenderedAmount) }}
									{{ __("at") }} {{ formatFor(invoiceCurrency, selectedRate) }} =
									<span class="font-semibold text-foreground">
										{{
											formatWithSymbol(
												invoiceCurrency,
												convertToBase(
													selectedCurrency,
													invoiceCurrency,
													tenderedAmount,
													selectedRate,
												),
											)
										}}
									</span>
								</p>
								<p
									:class="
										selectedRateIsStale
											? 'text-xs font-medium text-amber-600 dark:text-amber-500'
											: 'text-xs text-muted-foreground'
									"
								>
									{{
										selectedRateIsStale
											? __("Rate is from {0} and has not been updated today.", [
													selectedRateDate,
												])
											: __("Rate as of {0}", [selectedRateDate])
									}}
								</p>
							</template>
						</div>
					</div>

					<div v-if="isSplitPayment" class="space-y-2">
						<Button
							variant="outline"
							size="sm"
							class="w-full"
							@click="addSplitPayment"
							:disabled="!selectedMethod || tenderedAmount <= 0 || referenceMissing"
						>
							<Plus class="w-4 h-4" />
							{{ __("Add {0}", [__(selectedMethod)]) }} &ndash;
							{{ formatWithSymbol(selectedCurrency, tenderedAmount) }}
						</Button>

						<div v-if="splitPayments.length > 0" class="space-y-1">
							<div
								v-for="(sp, idx) in splitPayments"
								:key="sp.id"
								class="flex items-center justify-between bg-muted rounded-lg px-3 py-2 text-sm"
							>
								<div class="flex items-center gap-2">
									<component :is="getMethodIcon(sp.mode_of_payment)" class="w-5 h-5" />
									<span class="font-medium text-foreground">{{
										__(sp.mode_of_payment)
									}}</span>
									<span
										v-if="sp.masked_code"
										class="font-mono text-xs text-muted-foreground"
										>{{ sp.masked_code }}</span
									>
									<span
										v-if="sp.reference_no"
										class="font-mono text-xs text-muted-foreground"
										>{{ sp.reference_no }}</span
									>
								</div>
								<div class="flex items-center gap-2">
									<div class="text-right">
										<span class="font-bold text-foreground">
											{{ formatWithSymbol(sp.currency, sp.native_amount) }}
										</span>
										<span
											v-if="sp.currency !== invoiceCurrency"
											class="block text-xs text-muted-foreground"
										>
											@ {{ formatFor(invoiceCurrency, sp.exchange_rate) }} =
											{{ formatWithSymbol(invoiceCurrency, sp.base_amount) }}
										</span>
									</div>
									<button
										@click="removeSplitPayment(idx)"
										class="text-muted-foreground hover:text-destructive"
									>
										<X class="w-3.5 h-3.5" />
									</button>
								</div>
							</div>

							<div
								v-if="hasForeignTender"
								class="border-t border-border mt-1 pt-1 space-y-0.5 px-3"
							>
								<div
									v-for="group in tenderByCurrency"
									:key="group.currency"
									class="flex justify-between text-xs text-muted-foreground"
								>
									<span>{{ formatWithSymbol(group.currency, group.native) }}</span>
									<span>{{ formatWithSymbol(invoiceCurrency, group.base) }}</span>
								</div>
							</div>

							<div class="flex justify-between text-sm font-semibold px-3 pt-1">
								<span class="text-muted-foreground">{{ __("Total Paid") }}</span>
								<span class="text-primary">
									{{ formatWithSymbol(invoiceCurrency, splitTotal) }}
								</span>
							</div>
						</div>
					</div>

					<div v-if="!isSplitPayment" class="grid grid-cols-4 gap-1.5">
						<Button
							v-for="(amount, idx) in quickAmounts"
							:key="amount"
							:ref="
								(el) => {
									if (el) quickAmountRefs[idx] = (el as any).$el || el;
								}
							"
							variant="outline"
							size="sm"
							class="active:scale-95"
							@click="setQuickAmount(amount)"
							@keydown.enter.prevent="setQuickAmount(amount)"
							@keydown.up.prevent="focusAmountInput"
							@keydown.down.prevent="focusSubmitBtn"
							@keydown.left.prevent="focusQuickAmount(idx - 1)"
							@keydown.right.prevent="focusQuickAmount(idx + 1)"
						>
							{{ money(amount) }}
						</Button>
					</div>

					<div
						v-if="showCustomerCredit"
						class="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3 space-y-2"
						data-testid="customer-credit"
					>
						<div class="flex items-center justify-between">
							<span class="text-sm font-medium text-foreground">{{
								__("Customer Credit")
							}}</span>
							<Badge variant="secondary" class="text-[10px]">
								{{ __("Available") }}: {{ money(availableCreditTotal) }}
							</Badge>
						</div>
						<div
							v-for="source in creditSources"
							:key="creditKey(source)"
							class="flex items-center justify-between gap-2 text-xs"
						>
							<span class="min-w-0 truncate">
								{{
									source.source_type === "Payment Entry"
										? __("Advance payment")
										: __("Credit note")
								}}
								{{ source.source_name }}
								<span class="text-muted-foreground">({{ money(source.available) }})</span>
							</span>
							<NumberInput
								v-model="creditAllocations[creditKey(source)]"
								:min="0"
								:max="source.available"
								:precision="precisionFor(invoiceCurrency)"
								class="w-24 text-end text-sm"
								:aria-label="__('Credit to use from {0}', [source.source_name])"
							/>
						</div>
						<p
							v-if="creditApplied > 0"
							class="text-xs font-medium text-emerald-700 dark:text-emerald-300"
						>
							{{ __("Using {0} of customer credit", [money(creditApplied)]) }}
						</p>
					</div>

					<div
						v-if="cartStore.customer && !cartStore.isReturnMode && customerLoyaltyPoints > 0"
						class="bg-violet-500/5 border border-violet-500/20 rounded-xl p-3 space-y-2"
					>
						<div class="flex items-center justify-between">
							<div class="flex items-center gap-2">
								<Gift class="w-4 h-4 text-violet-500" />
								<span class="text-sm font-medium text-foreground">{{
									__("Loyalty Points")
								}}</span>
							</div>
							<Badge variant="secondary" class="text-[10px]">
								{{ customerLoyaltyPoints }} {{ __("pts") }} ({{
									money(customerLoyaltyAmount)
								}})
							</Badge>
						</div>

						<template v-if="cartStore.redeemLoyaltyPoints">
							<div class="flex items-center justify-between text-xs">
								<span class="text-violet-700 dark:text-violet-300 font-medium">
									{{ __("Redeeming") }}: {{ cartStore.loyaltyPoints }} {{ __("pts") }} =
									{{ money(cartStore.loyaltyAmount) }}
								</span>
								<Button
									variant="ghost"
									size="sm"
									class="h-6 px-2 text-[10px] text-destructive"
									@click="
										cartStore.clearLoyalty();
										showLoyaltyInput = false;
									"
								>
									{{ __("Remove") }}
								</Button>
							</div>
						</template>

						<template v-else-if="showLoyaltyInput">
							<div class="space-y-1.5">
								<div class="flex items-center gap-1.5">
									<NumberInput
										v-model="redeemPointsInput"
										:min="1"
										:max="maxRedeemablePoints"
										:precision="0"
										class="flex-1 text-sm"
									/>
									<span class="text-xs text-muted-foreground shrink-0"
										>/ {{ maxRedeemablePoints }} {{ __("pts") }}</span
									>
								</div>
								<p class="text-[11px] text-violet-600 dark:text-violet-400">
									{{ __("Discount") }}: {{ money(redeemInputAmount) }}
								</p>
								<div class="flex gap-1.5">
									<Button
										variant="default"
										size="sm"
										class="flex-1 bg-violet-600 hover:bg-violet-700 text-white text-xs"
										:disabled="redeemPointsInput < 1"
										@click="applyLoyalty"
									>
										{{ __("Apply") }}
									</Button>
									<Button
										variant="outline"
										size="sm"
										class="flex-1 text-xs"
										@click="cancelLoyaltyInput"
									>
										{{ __("Cancel") }}
									</Button>
								</div>
							</div>
						</template>

						<template v-else>
							<Button
								variant="outline"
								size="sm"
								class="w-full text-violet-600 dark:hover:bg-violet-950 text-xs"
								@click="openLoyaltyInput"
							>
								<Gift class="w-3 h-3" />
								{{ __("Redeem Points") }}
							</Button>
						</template>
					</div>

					<div v-if="posStore.allowWriteOffChange && !cartStore.isReturnMode" class="space-y-1">
						<div class="flex items-center justify-between">
							<label
								class="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
							>
								{{ __("Write Off") }}
							</label>
							<span class="text-xs text-muted-foreground">{{
								__("Small remaining amounts")
							}}</span>
						</div>
						<NumberInput
							v-model="writeOffInput"
							:min="0"
							:precision="moneyPrecision"
							placeholder="0.00"
							class="text-sm"
							@change="cartStore.writeOffAmount = writeOffInput || 0"
						/>
					</div>

					<div
						v-if="showChangeAllocator"
						class="mt-auto rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 space-y-2"
					>
						<div class="flex items-center justify-between">
							<p class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
								{{ __("Change") }}
							</p>
							<p
								class="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums"
							>
								{{ formatWithSymbol(invoiceCurrency, changeAmount) }}
							</p>
						</div>

						<div
							v-for="(leg, idx) in changeLegs"
							:key="`${leg.mode_of_payment}-${idx}`"
							data-testid="change-leg"
							:data-mode="leg.mode_of_payment"
							:data-currency="leg.currency"
						>
							<div class="flex items-center gap-2">
								<component
									:is="getMethodIcon(leg.mode_of_payment)"
									class="w-4 h-4 shrink-0"
								/>
								<span class="text-xs font-medium text-foreground truncate flex-1">
									{{ __(leg.mode_of_payment) }}
								</span>
								<NumberInput
									:model-value="leg.amount"
									:min="0"
									:precision="precisionFor(leg.currency)"
									class="w-28 text-right text-sm py-1"
									data-testid="change-leg-input"
									@update:model-value="updateChangeLeg(idx, Number($event) || 0)"
								/>
								<button
									v-if="changeLegs.length > 1"
									@click="removeChangeLeg(idx)"
									class="text-muted-foreground hover:text-destructive"
								>
									<X class="w-3.5 h-3.5" />
								</button>
							</div>
							<p
								v-if="leg.currency !== invoiceCurrency"
								class="pl-6 text-[10px] text-muted-foreground"
							>
								@ {{ formatFor(invoiceCurrency, leg.exchange_rate) }} =
								{{ formatWithSymbol(invoiceCurrency, leg.base_amount) }}
							</p>
						</div>

						<div class="flex flex-wrap gap-1">
							<Button
								v-for="mode in posStore.cashTenderModes"
								:key="mode.mode_of_payment"
								variant="outline"
								size="sm"
								class="text-xs h-7"
								data-testid="add-change-leg"
								:data-mode="mode.mode_of_payment"
								:disabled="changeRemaining <= 0"
								@click="addChangeLeg(mode.mode_of_payment)"
							>
								<Plus class="w-3 h-3" />
								{{ __(mode.mode_of_payment) }}
								<span v-if="changeRemaining > 0" class="text-muted-foreground">
									{{
										formatWithSymbol(
											mode.pos_tender_currency,
											changeRemainingIn(mode.pos_tender_currency),
										)
									}}
								</span>
							</Button>
						</div>

						<p
							v-if="!changeAllocationValid"
							class="text-xs font-medium text-destructive tabular-nums"
						>
							{{
								__("{0} of change is still unallocated", [
									formatWithSymbol(invoiceCurrency, changeRemaining),
								])
							}}
						</p>
					</div>

					<div class="flex gap-2" :class="showChangeAllocator ? 'mt-2' : 'mt-auto'">
						<div
							v-if="changeAmount > 0 && !showChangeAllocator"
							class="flex-1 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3 text-center"
						>
							<p class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mb-0.5">
								{{ __("Change") }}
							</p>
							<p
								class="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums"
							>
								{{ formatWithSymbol(invoiceCurrency, changeAmount) }}
							</p>
						</div>
						<div
							v-if="remainingAmount > 0"
							class="flex-1 bg-amber-500/5 border border-amber-500/20 rounded-xl p-3 text-center"
						>
							<p class="text-[10px] font-medium text-amber-600 dark:text-amber-400 mb-0.5">
								{{ remainingLabel }}
							</p>
							<p class="text-lg font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
								{{ money(remainingAmount) }}
							</p>
							<p
								v-if="outstandingSubmissionHint"
								class="mt-1 text-[10px] font-medium text-amber-600 dark:text-amber-400"
							>
								{{ outstandingSubmissionHint }}
							</p>
						</div>
					</div>

					<div class="space-y-1">
						<div class="flex items-center justify-between">
							<label
								class="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
							>
								{{ __("Posting Date") }}
							</label>
							<span
								v-if="!posStore.allowChangePostingDate"
								class="text-xs text-muted-foreground"
							>
								{{ __("Locked by POS Profile") }}
							</span>
						</div>
						<DateTimePicker
							v-model="cartStore.postingDate"
							mode="date"
							:disabled="!posStore.allowChangePostingDate"
							:clearable="false"
							:placeholder="__('Posting date')"
							class="text-sm"
						/>
					</div>
				</div>

				<div class="hidden lg:flex flex-col w-64 border-s border-border p-4 gap-3">
					<h3 class="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
						{{ __("Numpad") }}
					</h3>
					<div class="grid grid-cols-3 gap-1.5 flex-1">
						<Button
							v-for="(key, idx) in numpadKeys"
							:key="key"
							:ref="
								(el) => {
									if (el) numpadRefs[idx] = (el as any).$el || el;
								}
							"
							:variant="key === '⌫' ? 'destructive' : key === 'C' ? 'secondary' : 'outline'"
							class="text-base h-12"
							@click="handleNumpad(key)"
							@keydown.enter.prevent="handleNumpad(key)"
						>
							<Delete v-if="key === '⌫'" class="w-5 h-5" />
							<template v-else>{{ key }}</template>
						</Button>
					</div>
				</div>
			</div>

			<DialogFooter
				class="shrink-0 border-t border-border px-5 py-3 bg-muted/30 justify-between sm:justify-between"
			>
				<div class="hidden sm:flex items-center gap-2 text-[10px] text-muted-foreground">
					<kbd class="px-1.5 py-0.5 font-mono bg-muted rounded border border-border">Enter</kbd>
					<span>{{ __("Save & Print") }}</span>
					<span class="mx-1">|</span>
					<kbd class="px-1.5 py-0.5 font-mono bg-muted rounded border border-border"
						>Ctrl+Enter</kbd
					>
					<span>{{ __("Save Only") }}</span>
					<span class="mx-1">|</span>
					<kbd class="px-1.5 py-0.5 font-mono bg-muted rounded border border-border">Esc</kbd>
					<span>{{ __("Cancel") }}</span>
				</div>
				<div class="flex items-center gap-2">
					<Button variant="outline" @click="close" tabindex="-1">{{ __("Cancel") }}</Button>
					<Button
						variant="outline"
						class="font-medium"
						data-testid="save-payment"
						:disabled="isSubmitting || !canSubmit"
						@click="submitPayment(false)"
					>
						<template v-if="isSubmitting && !printAfterSave">
							<Loader2 class="w-4 h-4 animate-spin" />
						</template>
						<template v-else>
							<Save class="w-4 h-4" />
						</template>
						{{ __("Save Only") }}
					</Button>
					<Button
						ref="submitBtn"
						:variant="cartStore.isReturnMode ? 'destructive' : 'success'"
						class="font-bold px-4 shadow-md"
						:disabled="isSubmitting || !canSubmit"
						@click="submitPayment(true)"
					>
						<template v-if="isSubmitting && printAfterSave">
							<Loader2 class="w-4 h-4 animate-spin" />
							{{ __("Processing...") }}
						</template>
						<template v-else>
							<Printer class="w-4 h-4" />
							{{ cartStore.isReturnMode ? __("Return & Print") : __("Save & Print") }}
						</template>
					</Button>
				</div>
			</DialogFooter>
		</DialogContent>
	</Dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from "vue";
import { usePosStore } from "@/stores/posStore";
import { useMoney } from "@/composables/useMoney";
import { useCartStore } from "@/stores/cartStore";
import { useCustomerStore } from "@/stores/customerStore";
import { useAuthStore } from "@/stores/authStore";
import { usePaymentStore } from "@/stores/paymentStore";
import { call, showSuccess, showError, showInfo, isNetworkError } from "@/services/api";
import { __ } from "@/lib/translate";
import { usePrintInvoice } from "@/composables/usePrintInvoice";
import { submitDurableInvoice } from "@/services/invoiceSubmission";
import { useOfflineSale } from "@/composables/useOfflineSale";
import { isElectron } from "@/services/electronBridge";
import {
	completeLocalFiscalization,
	FiscalUncertainError,
	LocalFiscalRejected,
} from "@/services/fbrLocalService";
import { addPendingInvoice } from "@/services/dbBridge";
import { checkGiftCard, hasGiftCardActivity } from "@/services/giftCards";
import { hasPermission } from "@/services/userRights";
import { useOfflineStore } from "@/stores/offlineStore";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/badge";
import {
	Wallet,
	X,
	Check,
	Loader2,
	Delete,
	Gift,
	RotateCcw,
	Plus,
	Save,
	Printer,
	Banknote,
	CreditCard,
	Landmark,
	Smartphone,
	FileText,
	DollarSign,
} from "lucide-vue-next";

import {
	convertToBase,
	formatFor,
	formatWithSymbol,
	precisionFor,
	roundFor,
} from "@/composables/useCurrency";
import {
	buildChangeLeg,
	buildTenderLeg,
	changeBaseTotal,
	changeRemaining as remainingChange,
	groupTenderByCurrency,
	isChangeAllocationValid,
	mergeTenderLeg,
	negateForReturn,
	remainingIn,
	tenderBaseTotal,
	toInvoicePayments,
	type TenderContext,
} from "@/services/tenderLegs";
import type {
	CustomerCreditSource,
	GiftCardRefund,
	InvoiceChangeLeg,
	InvoiceData,
	InvoicePayment,
	IssuedGiftCard,
	RepriceResponse,
	TenderLeg,
} from "@/types/pos.types";
import { isOnline, extractErrorMessage, isTabConflictError } from "@/utils";
import { nowDate } from "@/utils/datetime";
import { formatTaxAmount } from "@/utils/numberFormat";
import {
	isPaymentDialogSaveAndPrintShortcut,
	isPaymentDialogSaveOnlyShortcut,
} from "@/components/dialogs/paymentDialogShortcuts";

const posStore = usePosStore();
const { moneyPrecision, percent } = useMoney();
const { printInvoice, printInvoiceLocal } = usePrintInvoice();
const { completeOfflineSale } = useOfflineSale();
const cartStore = useCartStore();

const amountDue = computed(() =>
	cartStore.returnRefund ? cartStore.returnRefund.refund : Math.abs(cartStore.grandTotal),
);
const customerStore = useCustomerStore();
const authStore = useAuthStore();
const paymentStore = usePaymentStore();
const offlineStore = useOfflineStore();

const amountInput = ref<InstanceType<typeof NumberInput> | null>(null);
const submitBtn = ref<InstanceType<typeof Button> | null>(null);
const methodRefs: Record<number, HTMLButtonElement> = {};
const quickAmountRefs: Record<number, HTMLElement> = {};
const numpadRefs: Record<number, HTMLElement> = {};

const selectedMethod = ref("");
const tenderedAmount = ref(0);
const creditSources = ref<CustomerCreditSource[]>([]);
const creditAllocations = ref<Record<string, number>>({});

function creditKey(source: CustomerCreditSource): string {
	return `${source.source_type}:${source.source_name}`;
}

const showCustomerCredit = computed(
	() =>
		posStore.useCustomerCredit &&
		!cartStore.isReturnMode &&
		!!cartStore.customer &&
		offlineStore.isOnline &&
		!isElectron() &&
		creditSources.value.length > 0,
);

const availableCreditTotal = computed(() => creditSources.value.reduce((sum, s) => sum + s.available, 0));

const creditApplied = computed(() => {
	if (!showCustomerCredit.value) return 0;
	return roundCurrency(
		creditSources.value.reduce(
			(sum, s) => sum + Math.min(Math.max(creditAllocations.value[creditKey(s)] || 0, 0), s.available),
			0,
		),
	);
});

watch(creditApplied, (credit) => {
	if (isSplitPayment.value) return;
	const due = roundCurrency(Math.max(amountDue.value - credit, 0));
	tenderedAmount.value = due;
	nextTick(() => amountInput.value?.setValue(due));
});
const isSubmitting = ref(false);
const writeOffInput = ref(0);
const printAfterSave = ref(false);

const isSplitPayment = ref(false);
const splitPayments = ref<TenderLeg[]>([]);

const referenceRef = ref<HTMLInputElement | null>(null);
const referenceNo = ref("");

const changeLegs = ref<InvoiceChangeLeg[]>([]);
const changeTouched = ref(false);

const customerLoyaltyPoints = ref(0);
const customerLoyaltyAmount = ref(0);
const customerConversionFactor = ref(1);
const customerBalance = ref<number | null>(null);
const customerCreditLimit = ref(0);

const showLoyaltyInput = ref(false);
const redeemPointsInput = ref(0);

const numpadKeys = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "C", "0", "⌫"];

const availableMethods = computed(() => {
	// the gift card mode is tendered only through a scanned card, never as a plain amount
	const methods = posStore.paymentMethods.filter((m) => m.mode_of_payment !== posStore.giftCardMode);
	if (methods.length > 0) return methods;
	return [{ mode_of_payment: "Cash" }, { mode_of_payment: "Card" }];
});

const giftCodeRef = ref<HTMLInputElement | null>(null);
const giftCodeInput = ref("");
const showGiftInput = ref(false);
const checkingGift = ref(false);

const canRedeemGiftCards = computed(
	() =>
		!!posStore.giftCardMode &&
		!cartStore.isReturnMode &&
		!cartStore.isGiftCardSale &&
		hasPermission("redeem_gift_card"),
);
const hasGiftCardLegs = computed(() => splitPayments.value.some((leg) => leg.gift_card));
const isGiftCardSale = computed(() => cartStore.isGiftCardSale || hasGiftCardLegs.value);

const quickAmounts = computed(() => {
	const total = amountDue.value;
	const amounts: number[] = [];
	const rounded = Math.ceil(total);
	amounts.push(rounded);
	amounts.push(Math.ceil(total / 10) * 10);
	amounts.push(Math.ceil(total / 50) * 50);
	amounts.push(Math.ceil(total / 100) * 100);
	return [...new Set(amounts)].sort((a, b) => a - b).slice(0, 4);
});

const invoiceCurrency = computed(() => posStore.invoiceCurrency || posStore.currency || "");

const selectedCurrency = computed(
	() => posStore.tenderCurrencyFor(selectedMethod.value) || invoiceCurrency.value,
);
const selectedRate = computed(() => posStore.tenderRateFor(selectedMethod.value));
const selectedPrecision = computed(() => precisionFor(selectedCurrency.value));
const selectedIsForeign = computed(() => selectedCurrency.value !== invoiceCurrency.value);
const selectedRateDate = computed(() => posStore.tenderModeFor(selectedMethod.value)?.rate_date || "");

const selectedRateIsStale = computed(
	() => selectedIsForeign.value && !!selectedRateDate.value && selectedRateDate.value < nowDate(),
);
const selectedRateMissing = computed(() => selectedIsForeign.value && !selectedRate.value);

const tenderContext = computed<TenderContext>(() => ({
	invoiceCurrency: invoiceCurrency.value,
	modeInfo: (mode: string) => posStore.tenderModeFor(mode),
}));

function buildLeg(mode: string, nativeAmount: number, id?: string): TenderLeg {
	return buildTenderLeg(mode, nativeAmount, tenderContext.value, id);
}

const selectedTakesReference = computed(() => {
	const mode = posStore.tenderModeFor(selectedMethod.value);
	return !!(mode?.takes_reference || mode?.requires_reference);
});
const selectedNeedsReference = computed(
	() => !!posStore.tenderModeFor(selectedMethod.value)?.requires_reference && !cartStore.isReturnMode,
);
const referenceMissing = computed(() => selectedNeedsReference.value && !referenceNo.value.trim());

watch(selectedMethod, () => {
	referenceNo.value = "";
});

function withReference(leg: TenderLeg): TenderLeg {
	const reference = referenceNo.value.trim();
	if (selectedTakesReference.value && reference) leg.reference_no = reference;
	return leg;
}

const activeLegs = computed<TenderLeg[]>(() => {
	if (isSplitPayment.value) return splitPayments.value;
	if (!selectedMethod.value || tenderedAmount.value <= 0) return [];
	return [withReference(buildLeg(selectedMethod.value, tenderedAmount.value, "single"))];
});

const splitTotal = computed(() => tenderBaseTotal(splitPayments.value, invoiceCurrency.value));
const legsBaseTotal = computed(() => tenderBaseTotal(activeLegs.value, invoiceCurrency.value));

const tenderByCurrency = computed(() => groupTenderByCurrency(activeLegs.value, invoiceCurrency.value));

const hasForeignTender = computed(() =>
	activeLegs.value.some((leg) => leg.currency !== invoiceCurrency.value),
);

const maxRedeemablePoints = computed(() => {
	const total = amountDue.value;
	const conversionFactor = customerConversionFactor.value || 1;
	const maxByTotal = Math.floor(total / conversionFactor);
	return Math.min(customerLoyaltyPoints.value, maxByTotal);
});

const redeemInputAmount = computed(() => {
	return redeemPointsInput.value * (customerConversionFactor.value || 1);
});

const paymentOfferGrandDiscount = computed(() => {
	if (cartStore.offerGrandTotalDiscountPct <= 0) return 0;
	const taxAmt = cartStore.calculatedTaxes
		.filter((t) => !t.included_in_print_rate)
		.reduce((s, t) => s + t.amount, 0);
	const base = cartStore.subtotal + taxAmt - cartStore.offerItemDiscountTotal;
	return (base * cartStore.offerGrandTotalDiscountPct) / 100;
});

const effectiveTendered = computed(() => legsBaseTotal.value);

const changeAmount = computed(() => {
	const total = amountDue.value - creditApplied.value;
	const diff = roundCurrency(effectiveTendered.value - total);
	return diff > 0 ? diff : 0;
});

const remainingAmount = computed(() => {
	const total = amountDue.value;
	const diff = roundCurrency(total - creditApplied.value - effectiveTendered.value);
	return diff > 0 ? diff : 0;
});

const hasRecordedPayment = computed(() => roundCurrency(effectiveTendered.value) > 0);

const defaultChangeMode = computed(() => {
	const modes = posStore.cashTenderModes;
	const configured = modes.find((mode) => mode.mode_of_payment === posStore.cashModeOfPayment);
	if (configured) return configured.mode_of_payment;
	const inInvoiceCurrency = modes.find((mode) => mode.pos_tender_currency === invoiceCurrency.value);
	return (inInvoiceCurrency || modes[0])?.mode_of_payment || posStore.cashModeOfPayment;
});

function buildChangeLegFor(mode: string, nativeAmount: number): InvoiceChangeLeg {
	return buildChangeLeg(mode, nativeAmount, tenderContext.value);
}

const changeAllocatedBase = computed(() => changeBaseTotal(changeLegs.value, invoiceCurrency.value));

const changeRemaining = computed(() =>
	remainingChange(changeAmount.value, changeLegs.value, invoiceCurrency.value),
);

const changeAllocationValid = computed(() =>
	isChangeAllocationValid(changeAmount.value, changeLegs.value, invoiceCurrency.value),
);

const showChangeAllocator = computed(
	() => changeAmount.value > 0 && posStore.allowMixedCurrencyTender && !cartStore.isReturnMode,
);

watch(
	changeAmount,
	(amount) => {
		if (amount <= 0 || cartStore.isReturnMode) {
			changeLegs.value = [];
			changeTouched.value = false;
			return;
		}
		if (!changeTouched.value) {
			changeLegs.value = [buildChangeLegFor(defaultChangeMode.value, amount)];
		}
	},
	{ immediate: true },
);

function addChangeLeg(mode: string) {
	const native = changeRemainingIn(posStore.tenderCurrencyFor(mode));
	changeTouched.value = true;
	changeLegs.value.push(buildChangeLegFor(mode, native));
}

function updateChangeLeg(index: number, nativeAmount: number) {
	const leg = changeLegs.value[index];
	if (!leg) return;
	changeTouched.value = true;
	changeLegs.value[index] = buildChangeLegFor(leg.mode_of_payment, nativeAmount);
}

function removeChangeLeg(index: number) {
	changeTouched.value = true;
	changeLegs.value.splice(index, 1);
}

function changeRemainingIn(currency: string): number {
	const mode = posStore.cashTenderModes.find((m) => m.pos_tender_currency === currency);
	return remainingIn(changeRemaining.value, currency, invoiceCurrency.value, mode?.exchange_rate || 0);
}

const canSubmitOutstanding = computed(() => {
	if (cartStore.isReturnMode || remainingAmount.value <= 0) return false;
	if (cartStore.isGiftCardSale) return false;
	if (posStore.allowCreditSale) return true;
	return hasRecordedPayment.value && posStore.allowPartialPayment;
});

const remainingLabel = computed(() => {
	return canSubmitOutstanding.value ? __("Outstanding After Save") : __("Remaining");
});

const outstandingSubmissionHint = computed(() => {
	if (!canSubmitOutstanding.value) return "";
	if (posStore.allowCreditSale) {
		return __("Invoice will be submitted with an outstanding credit balance.");
	}
	return __("Invoice will be submitted with a partial payment.");
});

const canSubmit = computed(() => {
	if (cartStore.isEmpty) return false;
	if (isGiftCardSale.value && !offlineStore.isOnline) return false;
	if (selectedRateMissing.value) return false;
	if (!isSplitPayment.value && referenceMissing.value) return false;
	const total = roundCurrency(amountDue.value);
	if (total <= 0) return true;
	if (remainingAmount.value > 0) {
		return canSubmitOutstanding.value;
	}
	if (!changeAllocationValid.value) return false;
	if (!isSplitPayment.value && !selectedMethod.value) return false;
	return roundCurrency(effectiveTendered.value + creditApplied.value) >= total;
});

onMounted(async () => {
	if (!posStore.allowChangePostingDate || !cartStore.postingDate) {
		cartStore.postingDate = nowDate();
	}

	tenderedAmount.value = roundCurrency(amountDue.value);
	if (availableMethods.value.length > 0) {
		selectedMethod.value = availableMethods.value[0].mode_of_payment;
	}
	nextTick(() => {
		amountInput.value?.focus();
	});

	if (cartStore.customer) {
		try {
			const credit = await paymentStore.fetchAvailableCredit(
				cartStore.customer.name,
				posStore.companyName,
			);
			creditSources.value = credit?.sources || [];
			if (credit) {
				customerLoyaltyPoints.value = credit.loyalty_points || 0;
				customerLoyaltyAmount.value = credit.loyalty_amount || 0;
			}
		} catch {
			/* ignore */
		}

		try {
			if (customerStore.selectedCustomerInfo?.name !== cartStore.customer.name) {
				await customerStore.getCustomerInfo(cartStore.customer.name);
			}
			const info = customerStore.selectedCustomerInfo;
			if (info && info.name === cartStore.customer.name) {
				customerBalance.value = info.balance ?? null;
				customerCreditLimit.value = info.credit_limit ?? 0;
				if ((info.loyalty_points ?? 0) > 0) {
					const conversionFactor = info.loyalty_program?.conversion_factor || 1;
					customerLoyaltyPoints.value = info.loyalty_points!;
					customerConversionFactor.value = conversionFactor;
					customerLoyaltyAmount.value = info.loyalty_points! * conversionFactor;
				}
			}
		} catch {
			/* non-critical */
		}
	}

	document.addEventListener("keydown", handleGlobalKeydown);
});

watch(
	() => cartStore.loyaltyAmount,
	() => {
		if (!isSplitPayment.value) {
			const newTotal = roundCurrency(amountDue.value);
			tenderedAmount.value = newTotal;
			nextTick(() => {
				amountInput.value?.setValue(newTotal);
			});
		}
	},
);

onUnmounted(() => {
	document.removeEventListener("keydown", handleGlobalKeydown);
});

function handleAmountInputSubmit(event: KeyboardEvent) {
	if (isSubmitting.value) return;

	if (referenceMissing.value && tenderedAmount.value > 0) {
		referenceRef.value?.focus();
		return;
	}

	if (isPaymentDialogSaveOnlyShortcut(event)) {
		if (canSubmit.value) {
			submitPayment(false);
		}
		return;
	}

	if (isSplitPayment.value) {
		addSplitPayment();
		return;
	}

	if (isPaymentDialogSaveAndPrintShortcut(event) && canSubmit.value) {
		submitPayment(true);
	}
}

function handleGlobalKeydown(e: KeyboardEvent) {
	if (!cartStore.showPaymentDialog || isSubmitting.value) return;

	if (isPaymentDialogSaveOnlyShortcut(e) && canSubmit.value) {
		e.preventDefault();
		e.stopPropagation();
		submitPayment(false);
		return;
	}

	if (isPaymentDialogSaveAndPrintShortcut(e) && canSubmit.value) {
		const target = e.target as HTMLElement;
		if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
		e.preventDefault();
		e.stopPropagation();
		submitPayment(true);
	}
}

function focusMethod(idx: number) {
	const methods = availableMethods.value;
	const clamped = Math.max(0, Math.min(idx, methods.length - 1));
	methodRefs[clamped]?.focus();
	selectMethod(methods[clamped].mode_of_payment);
}

function focusMethodByIndex() {
	const currentIdx = availableMethods.value.findIndex((m) => m.mode_of_payment === selectedMethod.value);
	focusMethod(currentIdx >= 0 ? currentIdx : 0);
}

function focusAmountInput() {
	amountInput.value?.focus();
}

function focusFirstQuickAmount() {
	(quickAmountRefs[0] as HTMLElement)?.focus();
}

function focusQuickAmount(idx: number) {
	const clamped = Math.max(0, Math.min(idx, quickAmounts.value.length - 1));
	(quickAmountRefs[clamped] as HTMLElement)?.focus();
}

function focusSubmitBtn() {
	const el = submitBtn.value?.$el as HTMLElement | undefined;
	(el as HTMLButtonElement)?.focus();
}

function selectMethod(method: string) {
	selectedMethod.value = method;
}

function setQuickAmount(amount: number) {
	const rounded = roundCurrency(amount);
	tenderedAmount.value = rounded;
	setTimeout(() => {
		amountInput.value?.setValue(rounded);
	});
	focusAmountInput();
}

function enableSplitPayment() {
	isSplitPayment.value = true;
	splitPayments.value = [];
	tenderedAmount.value = 0;
}

function refillTenderRemainder() {
	const owed = Math.max(0, roundCurrency(amountDue.value - splitTotal.value));
	const rate = posStore.tenderRateFor(selectedMethod.value) || 1;
	tenderedAmount.value = roundFor(selectedCurrency.value, owed / rate);
}

function addSplitPayment() {
	if (!selectedMethod.value || tenderedAmount.value <= 0) return;
	if (referenceMissing.value) {
		referenceRef.value?.focus();
		return;
	}
	const leg = withReference(buildLeg(selectedMethod.value, tenderedAmount.value));
	mergeTenderLeg(splitPayments.value, leg, tenderContext.value);
	referenceNo.value = "";
	refillTenderRemainder();
}

function removeSplitPayment(idx: number) {
	splitPayments.value.splice(idx, 1);
	cartStore.setGiftCardTender(hasGiftCardLegs.value || cartStore.returnGiftCards.length > 0);
	refillTenderRemainder();
}

function openGiftInput() {
	showGiftInput.value = true;
	nextTick(() => giftCodeRef.value?.focus());
}

function addGiftCardLeg(mode: string, amount: number, card: Partial<TenderLeg>) {
	if (!isSplitPayment.value) {
		isSplitPayment.value = true;
		splitPayments.value = [];
	}
	splitPayments.value.push({ ...buildLeg(mode, amount), ...card });
	const other = availableMethods.value[0]?.mode_of_payment;
	if (other) selectedMethod.value = other;
	refillTenderRemainder();
}

async function applyGiftCard() {
	const code = giftCodeInput.value.trim();
	if (!code || checkingGift.value) return;
	if (!isOnline()) {
		showError(__("Gift cards need a live connection."));
		return;
	}
	checkingGift.value = true;
	try {
		const card = await checkGiftCard(code, posStore.profileName);
		if (splitPayments.value.some((leg) => leg.gift_card === card.gift_card)) {
			showInfo(__("This gift card is already applied."));
			return;
		}
		// a sale paid by card is charged to the cent, so drop rounding before working out what is due
		cartStore.setGiftCardTender(true);
		const paidSoFar = isSplitPayment.value ? splitTotal.value : 0;
		const due = roundCurrency(amountDue.value - paidSoFar);
		const amount = roundCurrency(Math.min(card.balance, due));
		if (amount <= 0) {
			cartStore.setGiftCardTender(hasGiftCardLegs.value);
			showInfo(__("Nothing is left to pay."));
			return;
		}
		addGiftCardLeg(card.mode_of_payment, amount, {
			gift_card: card.gift_card,
			gift_card_auth: card.auth,
			masked_code: card.masked_code,
		});
		giftCodeInput.value = "";
		showGiftInput.value = false;
		showInfo(
			__("Gift card {0}: {1} applied, {2} left on the card.", [
				card.masked_code,
				money(amount),
				money(card.balance - amount),
			]),
		);
	} catch (error) {
		showError(extractErrorMessage(error));
	} finally {
		checkingGift.value = false;
	}
}

function refundToGiftCard(card: GiftCardRefund) {
	const paidSoFar = isSplitPayment.value ? splitTotal.value : 0;
	const due = roundCurrency(amountDue.value - paidSoFar);
	const amount = roundCurrency(Math.min(card.amount, due));
	if (amount <= 0) return;
	addGiftCardLeg(posStore.giftCardMode, amount, {
		gift_card: card.gift_card,
		masked_code: card.masked_code,
	});
}

watch(selectedCurrency, (next, prev) => {
	if (!prev || next === prev) return;
	refillTenderRemainder();
});

function openLoyaltyInput() {
	if (maxRedeemablePoints.value <= 0) {
		showInfo(__("No redeemable loyalty points for this invoice total"));
		return;
	}
	redeemPointsInput.value = maxRedeemablePoints.value;
	showLoyaltyInput.value = true;
}

function applyLoyalty() {
	const maxPoints = maxRedeemablePoints.value;
	if (maxPoints <= 0) return;

	const points = Math.min(Math.max(Number(redeemPointsInput.value) || 0, 1), maxPoints);
	const amount = roundCurrency(points * (customerConversionFactor.value || 1));
	if (amount <= 0) return;

	cartStore.setLoyalty(points, amount);
	if (!isSplitPayment.value) {
		const newTotal = roundCurrency(amountDue.value);
		tenderedAmount.value = newTotal;
		nextTick(() => {
			amountInput.value?.setValue(newTotal);
		});
	}
	showLoyaltyInput.value = false;
}

function cancelLoyaltyInput() {
	showLoyaltyInput.value = false;
}

function getMethodIcon(method: string) {
	const lower = method.toLowerCase();
	if (lower.includes("cash")) return Banknote;
	if (lower.includes("card") || lower.includes("credit") || lower.includes("debit")) return CreditCard;
	if (lower.includes("bank") || lower.includes("transfer")) return Landmark;
	if (lower.includes("mobile") || lower.includes("wallet")) return Smartphone;
	if (lower.includes("check") || lower.includes("cheque")) return FileText;
	return DollarSign;
}

function handleNumpad(key: string) {
	const current = String(tenderedAmount.value || "");
	if (key === "C") {
		tenderedAmount.value = 0;
		return;
	}
	const next = key === "⌫" ? parseFloat(current.slice(0, -1)) : parseFloat(current + key);
	tenderedAmount.value = roundFor(selectedCurrency.value, next || 0);
}

function validateForSubmission(): { valid: boolean; message?: string } {
	if (cartStore.isEmpty) {
		return { valid: false, message: __("Cart is empty") };
	}

	if (!cartStore.customer?.name) {
		return { valid: false, message: __("Customer is required") };
	}

	if (cartStore.isReturnMode) {
		if (!cartStore.returnAgainst) {
			return { valid: false, message: __("Return against invoice is required for returns") };
		}

		const invalidItems = cartStore.items.filter((item) => item.qty >= 0);
		if (invalidItems.length > 0) {
			return { valid: false, message: __("Return items must have negative quantities") };
		}

		if (cartStore.grandTotal >= 0) {
			return { valid: false, message: __("Return total must be negative (refund amount)") };
		}

		if (roundCurrency(effectiveTendered.value) > roundCurrency(amountDue.value) + 0.009) {
			return {
				valid: false,
				message: __("Only {0} can be paid back on this return.", [
					formatWithSymbol(invoiceCurrency.value, amountDue.value),
				]),
			};
		}
	} else {
		const invalidItems = cartStore.items.filter((item) => item.qty <= 0);
		if (invalidItems.length > 0) {
			return { valid: false, message: __("All items must have positive quantities") };
		}
	}

	if (isGiftCardSale.value && (!isOnline() || isElectron())) {
		return {
			valid: false,
			message: __("Gift cards need a live connection. This sale cannot be saved offline."),
		};
	}

	if (selectedRateMissing.value) {
		return {
			valid: false,
			message: __("No exchange rate is available for {0}. Set today's rate before accepting it.", [
				selectedCurrency.value,
			]),
		};
	}

	if (creditApplied.value > roundCurrency(amountDue.value)) {
		return { valid: false, message: __("Customer credit is more than the amount due.") };
	}

	if (!cartStore.isReturnMode && remainingAmount.value > 0 && !canSubmitOutstanding.value) {
		return {
			valid: false,
			message: __("Tendered {0} covers {1}. {2} is still due.", [
				formatWithSymbol(invoiceCurrency.value, effectiveTendered.value),
				formatWithSymbol(invoiceCurrency.value, amountDue.value),
				formatWithSymbol(invoiceCurrency.value, remainingAmount.value),
			]),
		};
	}

	if (!changeAllocationValid.value) {
		return {
			valid: false,
			message: __("Change of {0} is not fully allocated. {1} is unaccounted for.", [
				formatWithSymbol(invoiceCurrency.value, changeAmount.value),
				formatWithSymbol(invoiceCurrency.value, changeRemaining.value),
			]),
		};
	}

	return { valid: true };
}

function buildSubmissionPayments(): InvoicePayment[] {
	return toInvoicePayments(activeLegs.value, invoiceCurrency.value);
}

function buildInvoicePayload(): InvoiceData {
	const shiftName = posStore.posOpeningShift?.name || "";
	const payments = cartStore.isReturnMode
		? negateForReturn(buildSubmissionPayments())
		: buildSubmissionPayments();

	cartStore.setPayments(payments);
	cartStore.setChangeAmount(cartStore.isReturnMode ? 0 : changeAmount.value);
	cartStore.setChangeLegs(cartStore.isReturnMode ? [] : changeLegs.value.filter((leg) => leg.amount > 0));

	const invoiceData = cartStore.getInvoiceData(posStore.profileName, shiftName);

	if (!cartStore.isReturnMode && remainingAmount.value > 0 && posStore.allowCreditSale) {
		invoiceData.is_credit_sale = true;
	}

	if (creditApplied.value > 0) {
		invoiceData.customer_credit = creditSources.value
			.map((source) => ({
				source_type: source.source_type,
				source_name: source.source_name,
				amount: roundCurrency(
					Math.min(creditAllocations.value[creditKey(source)] || 0, source.available),
				),
			}))
			.filter((row) => row.amount > 0);
	}

	return invoiceData;
}

async function submitPayment(withPrint: boolean = true) {
	if (isSubmitting.value) return;

	if (showLoyaltyInput.value && !cartStore.redeemLoyaltyPoints && (redeemPointsInput.value || 0) > 0) {
		applyLoyalty();
	}

	if (!canSubmit.value) return;

	const validation = validateForSubmission();
	if (!validation.valid) {
		showError(validation.message || __("Validation failed"));
		return;
	}

	if (cartStore.pricingIssues.length) {
		showError(cartStore.pricingIssues.join("\n"));
		return;
	}

	const stockCheck = await cartStore.revalidateStock();
	if (!stockCheck.valid) {
		showError(stockCheck.messages.join("\n"));
		return;
	}

	isSubmitting.value = true;
	printAfterSave.value = withPrint;

	const invoiceData = buildInvoicePayload();
	const giftCardSale = hasGiftCardActivity(invoiceData);
	try {
		const shiftName = posStore.posOpeningShift?.name || "";

		if (giftCardSale || invoiceData.customer_credit?.length) {
			await submitGiftCardSale(invoiceData, withPrint);
			return;
		}

		if (isElectron() && window.electronAPI?.db) {
			const result = await window.electronAPI.db.addPendingInvoice({
				data: {
					...invoiceData,
					pos_opening_shift_local_id: shiftName,
					is_draft: false,
					is_return: cartStore.isReturnMode,
					receipt: cartStore.getReceiptSnapshot("", authStore.userFullName),
				},
				customer_name: cartStore.customerName,
				grand_total: cartStore.grandTotal,
			});

			const localId = result.id;
			posStore.lastInvoiceName = `LOCAL-${localId}`;

			if (cartStore.isReturnMode) {
				showSuccess(
					__("Return saved locally (#{0}). It will sync to server automatically.", [localId]),
				);
			} else {
				showSuccess(
					__("Invoice saved locally (#{0}). It will sync to server automatically.", [localId]),
				);
			}

			if (withPrint && localId && window.electronAPI?.print) {
				await printInvoiceLocal(localId);
			}

			cartStore.clearAll();
			return;
		}

		if (!isOnline()) {
			const saved = await completeOfflineSale(invoiceData, {
				withPrint,
				cashier: authStore.userFullName,
			});
			if (!saved) showError(__("Failed to save invoice offline"));
			return;
		}
		const result = await submitDurableInvoice(
			invoiceData,
			cartStore.getReceiptSnapshot("", authStore.userFullName),
			async () => {
				let response = await call<CreateInvoiceResult>("xpos.api.invoices.create_invoice", {
					data: JSON.stringify(invoiceData),
				});
				return await finalizeWithLocalFbr(response);
			},
		);
		if (handleRepricing(result)) return;

		posStore.lastInvoiceName = result.name;

		if (cartStore.isReturnMode) {
			showSuccess(__("Return {0} saved successfully!", [result.name]));
		} else {
			showSuccess(__("Invoice {0} saved successfully!", [result.name]));
		}

		cartStore.clearAll();
		if (withPrint && result.name) {
			try {
				await printInvoice(result.name);
			} catch {
				showError(__("Sale saved. Receipt printing failed; use Reprint."));
			}
		}
	} catch (error: unknown) {
		if (error instanceof FiscalUncertainError) {
			await holdForFiscalCheck(error, invoiceData, true);
		} else if (isTabConflictError(error)) {
			showError(__("This tab was changed on another terminal. Reload it and try again."));
			close();
			cartStore.openDraftDialog();
		} else if (isNetworkError(error)) {
			const saved = await completeOfflineSale(invoiceData, {
				withPrint,
				cashier: authStore.userFullName,
			});
			if (saved) return;
			showError(__("You are offline. Invoice could not be saved locally."));
		} else {
			showError(__("Payment failed: {0}", [extractErrorMessage(error)]));
		}
		console.error("Payment error:", error);
	} finally {
		isSubmitting.value = false;
		printAfterSave.value = false;
	}
}

/**
 * Gift card value moves only on a live server, so these sales skip the offline queue. If the
 * response is lost the cart stays put: paying again resends the same sale, which the server
 * recognises and never charges twice.
 */
async function submitGiftCardSale(invoiceData: InvoiceData, withPrint: boolean) {
	if (isElectron() || !isOnline()) {
		showError(
			invoiceData.customer_credit?.length
				? __("Customer credit needs a live connection. This sale cannot be saved offline.")
				: __("Gift cards need a live connection. This sale cannot be saved offline."),
		);
		return;
	}
	let result: CreateInvoiceResult;
	try {
		result = await call<CreateInvoiceResult>("xpos.api.invoices.create_invoice", {
			data: JSON.stringify(invoiceData),
		});
		result = await finalizeWithLocalFbr(result);
	} catch (error) {
		if (error instanceof FiscalUncertainError) {
			await holdForFiscalCheck(error, invoiceData, false);
		} else if (isNetworkError(error)) {
			showError(
				__(
					"The connection dropped before the server answered. Press Pay again to finish this sale; it will not be charged twice.",
				),
			);
		} else {
			showError(__("Payment failed: {0}", [extractErrorMessage(error)]));
		}
		return;
	}

	if (handleRepricing(result)) return;
	posStore.lastInvoiceName = result.name;
	showSuccess(__("Invoice {0} saved successfully!", [result.name]));
	if (result.issued_gift_cards?.length) cartStore.showIssuedGiftCards(result.issued_gift_cards);
	cartStore.clearAll();
	if (withPrint && result.name) {
		try {
			await printInvoice(result.name);
		} catch {
			showError(__("Sale saved. Receipt printing failed; use Reprint."));
		}
	}
}

function handleRepricing(result: CreateInvoiceResult): boolean {
	if (result.status !== "reprice_required") return false;
	cartStore.applyServerRepricing(result as unknown as RepriceResponse);
	showError((result as unknown as RepriceResponse).message);
	close();
	return true;
}

interface CreateInvoiceResult {
	name: string;
	usin?: string;
	issued_gift_cards?: IssuedGiftCard[];
	status?: string;
	doctype?: string;
	fbr_payload?: Record<string, unknown>;
	fbr_local_service_url?: string;
	message?: string;
}

/** Finish a sale the server saved as a draft waiting for FBR; other answers pass through. */
async function finalizeWithLocalFbr(pending: CreateInvoiceResult): Promise<CreateInvoiceResult> {
	if (pending.status === "fbr_uncertain")
		throw new FiscalUncertainError(pending.name || pending.usin || "", pending.message || "");
	if (pending.status !== "fbr_local_required") return pending;
	try {
		return await completeLocalFiscalization<CreateInvoiceResult>(pending);
	} catch (err) {
		if (!(err instanceof LocalFiscalRejected)) throw err;
		await call("xpos.api.invoices.discard_draft_invoice", {
			name: pending.name,
			doctype: pending.doctype,
		}).catch(() => {
			/* best-effort cleanup */
		});
		throw new Error(
			__("FBR fiscalization failed - both the FBR cloud and the local service are unavailable.") +
				" " +
				extractErrorMessage(err),
		);
	}
}

async function holdForFiscalCheck(error: FiscalUncertainError, invoiceData: InvoiceData, queued: boolean) {
	if (!queued) {
		await addPendingInvoice({
			data: invoiceData,
			receipt: cartStore.getReceiptSnapshot("", authStore.userFullName),
			customer_name: invoiceData.customer,
			grand_total: cartStore.grandTotal,
		});
	}
	cartStore.clearAll();
	close();
	showError(
		__("FBR did not confirm invoice {0}. Check it under Pending invoices before selling it again.", [
			error.invoice,
		]),
	);
	await offlineStore.syncPendingInvoices();
}

function close() {
	cartStore.closePaymentDialog();
}

function roundCurrency(value: number): number {
	return roundFor(invoiceCurrency.value, value);
}

function formatPrice(price: number | string) {
	return formatFor(invoiceCurrency.value, parseFloat(String(price) || "0"));
}

/** The same amount with the currency symbol, on the side the Currency doctype asks for. */
function money(price: number | string) {
	return formatWithSymbol(invoiceCurrency.value, parseFloat(String(price) || "0"));
}
</script>
