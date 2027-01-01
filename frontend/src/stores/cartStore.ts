import { newInvoiceId } from "@/services/invoiceSubmission";
import { defineStore } from "pinia";
import { ref, computed, watch, nextTick } from "vue";
import { call } from "@/services/api";
import { usePosStore } from "./posStore";
import { useSettingsStore } from "./settingsStore";
import { roundFor } from "@/composables/useCurrency";
import { getCachedItemByCode, getCachedStockForItem } from "@/services/dbBridge";
import type {
	CartItem,
	POSItem,
	InvoiceData,
	InvoiceItem,
	InvoiceChangeLeg,
	InvoicePayment,
	POSOffer,
	POSCoupon,
	CalculatedTax,
	DeliveryCharge,
	ReceiptSnapshot,
	OpenTab,
	GiftCardRefund,
	ReturnSettlement,
	IssuedGiftCard,
	RepriceResponse,
	BatchInfo,
	OrderForCart,
} from "@/types/pos.types";
import __ from "@/lib/translate";
import {
	evaluateOffers,
	computeGrandTotalDiscountPct,
	type OfferEvaluationResult,
} from "@/services/offerEngine";
import {
	resolveCartPricing,
	refreshPricingRuleSnapshot,
	type PricingSource,
	type ResolvedCartPricing,
} from "@/services/pricingService";
import type { CartPricingLine, FreeItemLine } from "@/services/pricingEngine";
import { nowDate, toDateOrNow } from "@/utils/datetime";
import { settleReturn, type ReturnRefund } from "@/services/returnSettlement";
import { debounce, isOnline } from "@/utils";

export interface CartSnapshot {
	v: 1;
	cartId: string;
	localId: string;
	pricingDirty: boolean;
	items: CartItem[];
	selectedCartIndex: number;
	customer: { name: string; customer_name?: string; [key: string]: unknown } | null;
	discountPercentage: number;
	discountAmount: number;
	ruleDiscountPercentage: number;
	ruleDiscountAmount: number;
	customerDiscountPercentage: number;
	applyDiscountOn: string;
	appliedOffers: POSOffer[];
	appliedCoupon: POSCoupon | null;
	couponCode: string;
	redeemLoyaltyPoints: boolean;
	loyaltyPoints: number;
	loyaltyAmount: number;
	orderNotes: string;
	deliveryDate: string;
	postingDate: string;
	salesPerson: string;
	writeOffAmount: number;
	selectedDeliveryCharge: DeliveryCharge | null;
	currency: string;
	conversionRate: number;
	isReturnMode: boolean;
	returnAgainst: string;
	returnItemCodes: string[];
	returnGiftCards: GiftCardRefund[];
	returnSettlement?: ReturnSettlement | null;
	giftCardTender: boolean;
	sourceOrder: { name: string; deposit: number } | null;
	sourceQuotation: string;
	currentDraftName: string;
	currentDraftModified: string;
	payments: InvoicePayment[];
	changeLegs: InvoiceChangeLeg[];
	changeAmount: number;
	effectivePriceList: string;
	pricingSource: PricingSource;
	repriceReview: RepriceResponse | null;
	offerConflict: boolean;
}

export interface CartToken {
	cartId: string;
	epoch: number;
}

/** What other open carts hold, so one serial or batch is not promised to two customers. */
export interface ForeignClaims {
	serialCart(serial: string): string;
	batchQty(itemCode: string, batchNo: string): number;
}

const EMPTY_CLAIMS: ForeignClaims = { serialCart: () => "", batchQty: () => 0 };

export function splitSerials(value: string | undefined): string[] {
	return (value || "")
		.split(/[\n,]+/)
		.map((serial) => serial.trim())
		.filter(Boolean);
}

export function lineDiscount(item: {
	qty: number;
	rate: number;
	discount_percentage?: number;
	discount_amount?: number;
}): number {
	if (item.discount_percentage) return (item.qty * item.rate * item.discount_percentage) / 100;
	return item.qty * (item.discount_amount || 0);
}

export function newCartId(): string {
	const rand =
		typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID().replace(/-/g, "")
			: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
	return `cart_${rand}`;
}

let cartRowSeq = 0;

function nextRowId(): string {
	cartRowSeq += 1;
	return `row-${Date.now().toString(36)}-${cartRowSeq}`;
}

function parsePricingRules(value: unknown): string[] {
	if (!value) return [];
	if (Array.isArray(value)) return value.map(String);
	const raw = String(value).trim();
	if (!raw) return [];
	if (raw.startsWith("[")) {
		try {
			const parsed = JSON.parse(raw);
			return Array.isArray(parsed) ? parsed.map(String) : [];
		} catch {
			return [];
		}
	}
	return raw
		.split(",")
		.map((name) => name.trim())
		.filter(Boolean);
}

function parseRuleName(value: unknown): string | undefined {
	return parsePricingRules(value)[0];
}

export const useCartStore = defineStore("cart", () => {
	const items = ref<CartItem[]>([]);
	const selectedCartIndex = ref(-1);
	const customer = ref<{
		name: string;
		customer_name?: string;
		image?: string;
		mobile_no?: string;
		email_id?: string;
		customer_group?: string;
		territory?: string;
	} | null>(null);
	const discountPercentage = ref(0);
	const discountAmount = ref(0);
	const showPaymentDialog = ref(false);
	const posStore = usePosStore();
	const isReturnMode = ref(false);
	const returnAgainst = ref("");
	const returnItemCodes = ref<string[]>([]);
	/** Cards that paid the sale being returned, and how much each may take back. */
	const returnGiftCards = ref<GiftCardRefund[]>([]);
	const returnSettlement = ref<ReturnSettlement | null>(null);
	/** A gift card is among this sale's tender, so the total is charged to the cent. */
	const giftCardTender = ref(false);
	/** Codes of cards just sold. Shown once, then forgotten: the server keeps only a hash. */
	const issuedGiftCards = ref<IssuedGiftCard[]>([]);
	const orderNotes = ref("");
	const deliveryDate = ref("");
	/** The Sales Order this cart bills, with the deposit already paid against it. */
	const sourceOrder = ref<{ name: string; deposit: number } | null>(null);
	/** The Quotation the cart was loaded from; saving it as an order marks the quotation Ordered. */
	const sourceQuotation = ref("");
	const orderDeposit = computed(() => (isReturnMode.value ? 0 : sourceOrder.value?.deposit || 0));
	const postingDate = ref(nowDate());
	const writeOffAmount = ref(0);
	const salesPerson = ref("");
	const redeemLoyaltyPoints = ref(false);
	const loyaltyPoints = ref(0);
	const loyaltyAmount = ref(0);
	const appliedOffers = ref<POSOffer[]>([]);
	const appliedCoupon = ref<POSCoupon | null>(null);
	const couponCode = ref("");
	const payments = ref<InvoicePayment[]>([]);
	const changeLegs = ref<InvoiceChangeLeg[]>([]);
	const changeAmount = ref(0);
	const currentDraftName = ref("");
	const currentDraftModified = ref("");
	const isSavingDraft = ref(false);
	const showDraftDialog = ref(false);
	const isLoadingDrafts = ref(false);
	const currency = ref("");
	const conversionRate = ref(1);
	const selectedDeliveryCharge = ref<DeliveryCharge | null>(null);
	const settingsStore = useSettingsStore();

	const ruleDiscountPercentage = ref(0);
	const ruleDiscountAmount = ref(0);
	const customerDiscountPercentage = ref(0);
	const applyDiscountOn = ref("Grand Total");
	const isPricingCart = ref(false);
	const pricingSource = ref<PricingSource>("server");

	const itemRatePrecision = computed(() => {
		const val = parseInt(String(settingsStore.currencyPrecision?.float_precision || ""), 10);
		return Number.isFinite(val) && val >= 0 ? val : 3;
	});

	function normalizeItemRate(rate: number | string): number {
		const parsed = Number(rate || 0);
		if (!Number.isFinite(parsed)) {
			return 0;
		}
		const p = itemRatePrecision.value;
		return Math.round((parsed + Number.EPSILON) * 10 ** p) / 10 ** p;
	}

	const offerEvaluation = computed<OfferEvaluationResult>(() => {
		return evaluateOffers(appliedOffers.value, items.value);
	});

	const firedOffers = computed(() => {
		const ev = offerEvaluation.value;
		const fired = new Set(
			[...ev.itemDiscounts, ...ev.freeItems, ...ev.grandTotalDiscounts, ...ev.loyaltyAwards].map(
				(row) => row.offer_name,
			),
		);
		return appliedOffers.value.filter(
			(o) => fired.has(o.name) || (o as Record<string, unknown>).promo_source === "Promotional Scheme",
		);
	});

	const offerItemDiscountTotal = computed(() => {
		const eval_ = offerEvaluation.value;
		if (!eval_.itemDiscounts.length) return 0;

		let total = 0;
		for (const disc of eval_.itemDiscounts) {
			const item = items.value.find((i) =>
				disc.uid ? i.uid === disc.uid : i.item_code === disc.item_code,
			);
			if (!item) continue;
			const lineAmt = Math.abs(item.qty) * item.rate;
			if (disc.fixed_rate !== null) {
				total += Math.max(0, lineAmt - Math.abs(item.qty) * disc.fixed_rate);
			} else if (disc.discount_percentage > 0) {
				total += (lineAmt * disc.discount_percentage) / 100;
			} else if (disc.discount_amount > 0) {
				total += disc.discount_amount * Math.abs(item.qty);
			}
		}
		return Math.round(total * 100) / 100;
	});

	const offerGrandTotalDiscountPct = computed(() =>
		computeGrandTotalDiscountPct(offerEvaluation.value.grandTotalDiscounts),
	);

	const itemCount = computed(() =>
		items.value.reduce((sum: number, item: CartItem) => sum + Math.abs(item.qty), 0),
	);

	const subtotal = computed(() =>
		items.value.reduce((sum: number, item: CartItem) => {
			return sum + (item.qty * item.rate - lineDiscount(item));
		}, 0),
	);

	/** Sells a gift card, or returns one: money, not goods, so no tax and no rounding. */
	const isGiftCardSale = computed(() => {
		const giftItem = usePosStore().giftCards?.item;
		return items.value.some(
			(item) => item.gift_card_issue || item.gift_card || (!!giftItem && item.item_code === giftItem),
		);
	});

	/**
	 * An additional discount on "Net Total" comes off the pre-tax net, and ERPNext then charges
	 * the taxes on what is left. Offers flatten every discount into one amount off the grand
	 * total (getInvoiceData), so with an offer the discount is taken off the grand total instead.
	 */
	const discountOnNetTotal = computed(
		() =>
			applyDiscountOn.value === "Net Total" &&
			!isReturnMode.value &&
			!isGiftCardSale.value &&
			(discountPercentage.value > 0 || discountAmount.value > 0) &&
			!(offerItemDiscountTotal.value > 0 || offerGrandTotalDiscountPct.value > 0),
	);

	const taxBreakdown = computed(() => {
		const posStore = usePosStore();
		const none = { taxes: [] as CalculatedTax[], netTotal: subtotal.value, netDiscount: 0 };
		if (isGiftCardSale.value) return none;
		const taxDetails = posStore.taxes || [];
		const taxInclusive = posStore.taxInclusiveMode;

		const profileAccountHeads = new Set(taxDetails.map((t) => t.account_head));
		const rateFor = (tax: (typeof taxDetails)[number], taxMap: Record<string, number> | undefined) =>
			taxMap && tax.account_head in taxMap ? taxMap[tax.account_head] : tax.rate;

		const rowFractions = (taxMap: Record<string, number> | undefined) => {
			const fractions: number[] = [];
			let cumulative = 0;
			const cumulativeAt: number[] = [];
			taxDetails.forEach((tax, index) => {
				const rate = rateFor(tax, taxMap) / 100;
				const ref = (Number(tax.row_id) || index) - 1;
				const valid = ref >= 0 && ref < index;
				let fraction = 0;
				if (tax.charge_type === "On Net Total") fraction = rate;
				else if (tax.charge_type === "On Previous Row Amount" && valid)
					fraction = rate * fractions[ref];
				else if (tax.charge_type === "On Previous Row Total" && valid)
					fraction = rate * (1 + cumulativeAt[ref]);
				fractions.push(fraction);
				cumulative += fraction;
				cumulativeAt.push(cumulative);
			});
			return fractions;
		};

		const itemNets: {
			net: number;
			taxMap: Record<string, number> | undefined;
			divisor: number;
			fractions: number[];
		}[] = [];
		for (const item of items.value) {
			const itemTotal = item.qty * item.rate;
			const discount = lineDiscount(item);
			const fractions = rowFractions(item.item_tax_map);
			// Like ERPNext's determine_exclusive_rate, an inclusive price is split by the sum of
			// all inclusive rates on the item, not by each rate on its own.
			let inclusiveRates = 0;
			if (taxInclusive) {
				inclusiveRates = fractions.reduce((sum, fraction) => sum + fraction * 100, 0);
				for (const [accountHead, rate] of Object.entries(item.item_tax_map || {})) {
					if (!profileAccountHeads.has(accountHead)) inclusiveRates += rate;
				}
			}
			itemNets.push({
				net: itemTotal - discount,
				taxMap: item.item_tax_map,
				divisor: 100 + inclusiveRates,
				fractions,
			});
		}

		if (itemNets.length === 0) return none;

		// The net total before tax, and the discount ERPNext takes off it.
		const netTotal = itemNets.reduce((sum, { net, divisor }) => sum + (net * 100) / divisor, 0);
		let netDiscount = 0;
		if (discountOnNetTotal.value) {
			netDiscount =
				discountPercentage.value > 0
					? (netTotal * discountPercentage.value) / 100
					: discountAmount.value;
		}
		const netFactor = netTotal && netDiscount ? (netTotal - netDiscount) / netTotal : 1;
		if (netFactor !== 1) {
			for (const row of itemNets) row.net *= netFactor;
		}

		const result: CalculatedTax[] = [];

		taxDetails.forEach((tax, index) => {
			// The server sets every row except "Actual" inclusive or exclusive from the profile's
			// Tax Inclusive setting (apply_tax_inclusive), whatever the template row says.
			const isIncluded = taxInclusive && tax.charge_type !== "Actual";
			let totalTaxAmount = 0;

			for (const { net, divisor, fractions } of itemNets) {
				const exclusiveNet = isIncluded ? (net * 100) / divisor : net;
				totalTaxAmount += exclusiveNet * fractions[index];
			}

			if (tax.charge_type === "Actual") {
				totalTaxAmount = tax.rate;
			}

			if (totalTaxAmount !== 0) {
				result.push({
					description: tax.description || "Tax",
					rate: tax.rate,
					amount: Math.round(totalTaxAmount * 100) / 100,
					included_in_print_rate: isIncluded,
				});
			}
		});

		const extraTaxAccounts: Map<string, number> = new Map();

		for (const { net, taxMap, divisor } of itemNets) {
			if (!taxMap) continue;
			for (const [accountHead, rate] of Object.entries(taxMap)) {
				if (profileAccountHeads.has(accountHead)) continue;
				const taxAmount = taxInclusive ? (net * rate) / divisor : (net * rate) / 100;
				extraTaxAccounts.set(accountHead, (extraTaxAccounts.get(accountHead) || 0) + taxAmount);
			}
		}

		for (const [accountHead, amount] of extraTaxAccounts) {
			if (amount !== 0) {
				const desc = accountHead.split(" - ")[0] || "Tax";
				result.push({
					description: desc,
					rate: 0,
					amount: Math.round(amount * 100) / 100,
					included_in_print_rate: taxInclusive,
				});
			}
		}

		return { taxes: result, netTotal, netDiscount };
	});

	const calculatedTaxes = computed(() => taxBreakdown.value.taxes);

	const taxAmount = computed(() => {
		return calculatedTaxes.value
			.filter((t) => !t.included_in_print_rate)
			.reduce((sum, t) => sum + t.amount, 0);
	});

	const includedTaxAmount = computed(() => {
		return calculatedTaxes.value
			.filter((t) => t.included_in_print_rate)
			.reduce((sum, t) => sum + t.amount, 0);
	});

	const totalTaxAmount = computed(() => {
		return calculatedTaxes.value.reduce((sum, t) => sum + t.amount, 0);
	});

	const totalAfterOffers = computed(() => {
		let total = subtotal.value + taxAmount.value;

		// Apply offer item-level discounts
		if (offerItemDiscountTotal.value > 0) {
			total -= offerItemDiscountTotal.value;
		}

		// Apply offer grand total discounts
		if (offerGrandTotalDiscountPct.value > 0) {
			total -= (total * offerGrandTotalDiscountPct.value) / 100;
		}
		return total;
	});

	/** The additional (invoice-level) discount, as the amount it takes off. */
	const additionalDiscount = computed(() => {
		if (discountOnNetTotal.value) return taxBreakdown.value.netDiscount;
		if (discountPercentage.value > 0) return (totalAfterOffers.value * discountPercentage.value) / 100;
		return discountAmount.value > 0 ? discountAmount.value : 0;
	});

	const totalBeforeDeposit = computed(() => {
		// With a Net Total discount the taxes are already on the discounted net, and an
		// included tax shrinks with it: total = net total - discount + taxes.
		let total = discountOnNetTotal.value
			? taxBreakdown.value.netTotal + totalTaxAmount.value
			: totalAfterOffers.value;
		total -= additionalDiscount.value;
		if (!isReturnMode.value && redeemLoyaltyPoints.value && loyaltyAmount.value > 0) {
			total -= loyaltyAmount.value;
		}
		if (!isReturnMode.value && writeOffAmount.value > 0) {
			total -= writeOffAmount.value;
		}
		if (!isReturnMode.value && selectedDeliveryCharge.value) {
			total += selectedDeliveryCharge.value.rate || 0;
		}
		return isReturnMode.value ? total : Math.max(0, total);
	});

	const depositApplied = computed(() =>
		orderDeposit.value > 0 ? Math.min(orderDeposit.value, Math.max(0, totalBeforeDeposit.value)) : 0,
	);

	const unroundedTotal = computed(() => totalBeforeDeposit.value - depositApplied.value);

	const grandTotal = computed(() => {
		const posStore = usePosStore();
		let total = unroundedTotal.value;
		// card value is exact money, so a sale that sells or spends one is never rounded
		if (!posStore.disableRoundedTotal && total !== 0 && !isGiftCardSale.value && !giftCardTender.value) {
			total = Math.round(total);
		}
		return roundFor(posStore.invoiceCurrency || posStore.currency, total);
	});

	const returnRefund = computed<ReturnRefund | null>(() =>
		isReturnMode.value && returnSettlement.value
			? settleReturn(returnSettlement.value, grandTotal.value)
			: null,
	);

	/** What rounding added to (or took off) the total, for display only. */
	const roundingAdjustment = computed(() => grandTotal.value - unroundedTotal.value);

	const isEmpty = computed(() => items.value.length === 0);

	const customerName = computed(() => {
		if (!customer.value) return "Walk-in Customer";
		return customer.value.customer_name || customer.value.name;
	});

	const totalPayments = computed(() => payments.value.reduce((sum, p) => sum + (p.amount || 0), 0));

	const remainingPayment = computed(() => Math.max(0, grandTotal.value - totalPayments.value));

	const hasOffers = computed(() => appliedOffers.value.length > 0 || !!appliedCoupon.value);

	function stockQtyOf(row: { qty: number; conversion_factor?: number }): number {
		return row.qty * (row.conversion_factor || 1);
	}

	function getStockReservations(): { item_code: string; stock_qty: number }[] {
		const totals = new Map<string, number>();

		for (const row of items.value) {
			if (Number(row.is_stock_item) === 0) continue;
			totals.set(row.item_code, (totals.get(row.item_code) || 0) + stockQtyOf(row));
		}

		return [...totals.entries()]
			.filter(([, stock_qty]) => stock_qty !== 0)
			.map(([item_code, stock_qty]) => ({ item_code, stock_qty }));
	}

	/** What the other open carts hold. Set by the session store; empty with a single cart. */
	let foreignClaimsProvider: () => ForeignClaims = () => EMPTY_CLAIMS;
	function setForeignClaims(provider: (() => ForeignClaims) | null): void {
		foreignClaimsProvider = provider ?? (() => EMPTY_CLAIMS);
	}

	function committedStockQty(itemCode: string, batchNo?: string): number {
		const elsewhere = batchNo ? foreignClaimsProvider().batchQty(itemCode, batchNo) : 0;
		return (
			elsewhere +
			items.value
				.filter((i: CartItem) => {
					if (i.item_code !== itemCode) return false;
					return batchNo ? i.batch_no === batchNo : true;
				})
				.reduce((sum: number, i: CartItem) => sum + stockQtyOf(i), 0)
		);
	}

	function checkAvailability(
		item: POSItem,
		requestedQty: number,
		conversionFactor = 1,
		batchNo?: string,
		replacesRowQty = 0,
	): { allowed: boolean; message?: string } {
		const posStore = usePosStore();

		if (posStore.stockSettings?.allow_negative_stock) {
			return { allowed: true };
		}
		if (!posStore.blockSaleBeyondAvailableQty) {
			return { allowed: true };
		}
		if (Number(item.is_stock_item) === 0 || Number(item.allow_negative_stock)) {
			return { allowed: true };
		}

		const uomLabel = item.uom || item.stock_uom;
		const actualQty = item.actual_qty ?? 0;
		if (actualQty <= 0) {
			return { allowed: false, message: __("{0} is out of stock", [item.item_name]) };
		}

		const requestedStockQty = requestedQty * (conversionFactor || 1);

		if (batchNo) {
			const batchQty = getBatchQty(item, batchNo);
			if (batchQty !== undefined) {
				const committedInBatch = committedStockQty(item.item_code, batchNo) - replacesRowQty;
				if (committedInBatch + requestedStockQty > batchQty) {
					return {
						allowed: false,
						message: __("Only {0} of batch {1} available", [String(batchQty), batchNo]),
					};
				}
			}
		}

		const committed = committedStockQty(item.item_code) - replacesRowQty;
		if (committed + requestedStockQty > actualQty) {
			return {
				allowed: false,
				message: __("Only {0} {1} of {2} available", [String(actualQty), uomLabel, item.item_name]),
			};
		}

		return { allowed: true };
	}

	function getBatchQty(item: POSItem, batchNo: string): number | undefined {
		const batches = item.batches as { batch_no: string; qty: number }[] | undefined;
		return batches?.find((b) => b.batch_no === batchNo)?.qty;
	}

	function canAddItem(item: POSItem): { allowed: boolean; message?: string } {
		return checkAvailability(item, 1, (item as CartItem).conversion_factor || 1, item.batch_no);
	}

	async function revalidateStock(): Promise<{ valid: boolean; messages: string[] }> {
		const posStore = usePosStore();

		if (posStore.stockSettings?.allow_negative_stock || !posStore.blockSaleBeyondAvailableQty) {
			return { valid: true, messages: [] };
		}
		if (isReturnMode.value) {
			return { valid: true, messages: [] };
		}

		const stockItems = items.value.filter(
			(i: CartItem) => Number(i.is_stock_item) !== 0 && !Number(i.allow_negative_stock),
		);
		if (stockItems.length === 0) {
			return { valid: true, messages: [] };
		}

		const warehouse = posStore.warehouse;
		if (!warehouse) {
			return { valid: true, messages: [] };
		}

		const token = captureCart();
		const itemCodes = [...new Set(stockItems.map((i: CartItem) => i.item_code))];
		const freshMap = await fetchAvailability(itemCodes, warehouse, posStore.profileName);
		if (!isCurrentCart(token)) {
			return {
				valid: false,
				messages: [__("The cart changed while stock was being checked. Try again.")],
			};
		}

		if (freshMap.size === 0) {
			return { valid: true, messages: [] };
		}

		for (const row of items.value) {
			const qty = freshMap.get(row.item_code);
			if (qty !== undefined) row.actual_qty = qty;
		}

		const messages: string[] = [];
		for (const [itemCode, available] of freshMap) {
			if (!stockItems.some((i: CartItem) => i.item_code === itemCode)) continue;
			const required = committedStockQty(itemCode);
			if (required > available) {
				const row = stockItems.find((i: CartItem) => i.item_code === itemCode);
				messages.push(
					__("Only {0} {1} of {2} available", [
						String(available),
						row?.stock_uom || "",
						row?.item_name || itemCode,
					]),
				);
			}
		}

		return { valid: messages.length === 0, messages };
	}

	async function fetchAvailability(
		itemCodes: string[],
		warehouse: string,
		posProfile: string,
	): Promise<Map<string, number>> {
		try {
			const fresh = await call<{ item_code: string; actual_qty: number }[]>(
				"xpos.api.items.get_stock_availability",
				{
					items: JSON.stringify(itemCodes),
					warehouse,
					pos_profile: posProfile || undefined,
				},
			);
			if (fresh?.length) {
				return new Map(fresh.map((s) => [s.item_code, s.actual_qty || 0]));
			}
		} catch {}

		const cached = new Map<string, number>();
		for (const itemCode of itemCodes) {
			try {
				const entry = await getCachedStockForItem(warehouse, itemCode);
				if (entry) cached.set(itemCode, entry.actual_qty);
			} catch {}
		}
		return cached;
	}

	function addItem(item: POSItem): { success: boolean; message?: string } {
		if (isGiftCardSale.value) {
			return { success: false, message: __("Sell gift cards on their own sale, without other items.") };
		}
		if (
			isReturnMode.value &&
			returnItemCodes.value.length > 0 &&
			!returnItemCodes.value.includes(item.item_code)
		) {
			return { success: false, message: __("This item is not in the original invoice") };
		}

		const stockCheck = canAddItem(item);
		if (!stockCheck.allowed && !isReturnMode.value) {
			return { success: false, message: stockCheck.message };
		}

		if (!items.value.length) postingDate.value = nowDate();

		const sellingUom = item.uom || item.stock_uom;
		const existing = items.value.find(
			(i: CartItem) =>
				i.item_code === item.item_code &&
				!i.serial_no &&
				!i.batch_no &&
				(i.uom || i.stock_uom) === sellingUom,
		);

		if (existing) {
			existing.qty += isReturnMode.value ? -1 : 1;
		} else {
			items.value.push({
				uid: nextRowId(),
				item_code: item.item_code,
				item_name: item.item_name,
				local_item_name: item.local_item_name,
				rate: normalizeItemRate(item.rate || 0),
				qty: isReturnMode.value ? -1 : 1,
				uom: item.uom || item.stock_uom,
				stock_uom: item.stock_uom,
				image: item.image,
				discount_percentage: 0,
				discount_amount: 0,
				serial_no: item.serial_no || "",
				batch_no: item.batch_no || "",
				actual_qty: item.actual_qty || 0,
				is_stock_item: item.is_stock_item,
				has_serial_no: item.has_serial_no,
				has_batch_no: item.has_batch_no,
				conversion_factor: (item as CartItem).conversion_factor || 1,
				item_group: item.item_group,
				brand: item.brand,
				variant_of: item.variant_of,
			});
		}

		return { success: true };
	}

	function addGiftCardLine(amount: number): { success: boolean; message?: string } {
		const config = usePosStore().giftCards;
		if (!config)
			return { success: false, message: __("Gift cards are not enabled on this POS Profile.") };
		if (isReturnMode.value || items.value.some((item) => !item.gift_card_issue)) {
			return { success: false, message: __("Sell gift cards on their own sale, without other items.") };
		}
		const value = normalizeItemRate(amount);
		if (!(value > 0)) return { success: false, message: __("Enter the value of the gift card.") };
		if (config.min_amount && value < config.min_amount) {
			return {
				success: false,
				message: __("The minimum gift card value is {0}.", [config.min_amount]),
			};
		}
		if (config.max_amount && value > config.max_amount) {
			return {
				success: false,
				message: __("The maximum gift card value is {0}.", [config.max_amount]),
			};
		}
		items.value.push({
			uid: nextRowId(),
			item_code: config.item,
			item_name: __("Gift Card"),
			rate: value,
			qty: 1,
			uom: "Nos",
			stock_uom: "Nos",
			discount_percentage: 0,
			discount_amount: 0,
			is_stock_item: false,
			conversion_factor: 1,
			gift_card_issue: true,
		});
		return { success: true };
	}

	function setGiftCardTender(active: boolean): void {
		giftCardTender.value = active;
	}

	function showIssuedGiftCards(cards: IssuedGiftCard[]): void {
		issuedGiftCards.value = cards;
	}

	function dismissIssuedGiftCards(): void {}

	function canAddItemWithDetails(
		item: POSItem,
		qty: number,
		batchNo?: string,
		conversionFactor = 1,
	): { allowed: boolean; message?: string } {
		return checkAvailability(item, qty, conversionFactor, batchNo);
	}

	function addItemWithDetails(
		item: POSItem,
		qty: number,
		rate: number,
		uom?: string,
		serialNo?: string,
		batchNo?: string,
		conversionFactor?: number,
	): { success: boolean; message?: string } {
		if (
			isReturnMode.value &&
			returnItemCodes.value.length > 0 &&
			!returnItemCodes.value.includes(item.item_code)
		) {
			return { success: false, message: __("This item is not in the original invoice") };
		}

		if (!isReturnMode.value) {
			const taken = splitSerials(serialNo).find((serial) => foreignClaimsProvider().serialCart(serial));
			if (taken) {
				return {
					success: false,
					message: __("Serial {0} is already in {1}", [
						taken,
						foreignClaimsProvider().serialCart(taken),
					]),
				};
			}
		}

		if (!isReturnMode.value) {
			const stockCheck = canAddItemWithDetails(item, qty, batchNo, conversionFactor || 1);
			if (!stockCheck.allowed) {
				return { success: false, message: stockCheck.message };
			}
		}

		if (!items.value.length) postingDate.value = nowDate();

		if (!serialNo) {
			const existing = items.value.find(
				(i: CartItem) =>
					!i.gift_card &&
					i.item_code === item.item_code &&
					!i.serial_no &&
					i.uom === (uom || item.uom || item.stock_uom) &&
					i.batch_no === (batchNo || "") &&
					(!isReturnMode.value || i.rate === normalizeItemRate(rate)),
			);
			if (existing) {
				const addQty = isReturnMode.value ? -Math.abs(qty) : qty;
				existing.qty += addQty;
				if (rate) existing.rate = normalizeItemRate(rate);
				return { success: true };
			}
		}

		items.value.push({
			uid: nextRowId(),
			item_code: item.item_code,
			item_name: item.item_name,
			local_item_name: item.local_item_name,
			rate: normalizeItemRate(rate),
			qty: isReturnMode.value ? -Math.abs(qty) : qty,
			uom: uom || item.uom || item.stock_uom,
			stock_uom: item.stock_uom,
			image: item.image,
			discount_percentage: 0,
			discount_amount: 0,
			serial_no: serialNo || "",
			batch_no: batchNo || "",
			actual_qty: item.actual_qty || 0,
			is_stock_item: item.is_stock_item,
			has_serial_no: item.has_serial_no,
			has_batch_no: item.has_batch_no,
			conversion_factor: conversionFactor || 1,
			item_group: item.item_group,
			brand: item.brand,
			variant_of: item.variant_of,
		});

		return { success: true };
	}

	function removeItem(index: number): void {
		if (index < 0 || index >= items.value.length) return;
		items.value.splice(index, 1);
		if (items.value.length === 0) {
			selectedCartIndex.value = -1;
		} else if (selectedCartIndex.value > index) {
			selectedCartIndex.value -= 1;
		} else if (selectedCartIndex.value === index) {
			selectedCartIndex.value = Math.min(index, items.value.length - 1);
		}
		syncFreeItems();
	}

	function setSelectedCartIndex(index: number): void {
		selectedCartIndex.value = index;
	}

	function updateItemQty(index: number, qty: number): { success: boolean; message?: string } {
		if (qty === 0) {
			removeItem(index);
			return { success: true };
		}

		const item = items.value[index];
		if (!item) return { success: false, message: __("Item not found") };

		if (!isReturnMode.value && qty > item.qty) {
			const stockCheck = checkAvailability(
				item,
				qty,
				item.conversion_factor || 1,
				item.batch_no || undefined,
				stockQtyOf(item),
			);
			if (!stockCheck.allowed) {
				return { success: false, message: stockCheck.message };
			}
		}

		items.value[index].qty = qty;
		syncFreeItems();
		return { success: true };
	}

	function updateItemRate(index: number, rate: number): void {
		items.value[index].rate = normalizeItemRate(rate);
		items.value[index].pos_rate_overridden = true;
		items.value[index].pos_price_unavailable = false;
	}

	function updateItemDiscount(index: number, type: "percentage" | "amount", value: number): void {
		if (type === "percentage") {
			items.value[index].discount_percentage = value;
			items.value[index].discount_amount = 0;
		} else {
			items.value[index].discount_amount = value;
			items.value[index].discount_percentage = 0;
		}
		items.value[index].pos_pricing_rules = [];
	}

	function updateItemUOM(index: number, uom: string, rate: number, conversionFactor: number): void {
		items.value[index].uom = uom;
		items.value[index].rate = normalizeItemRate(rate);
		items.value[index].conversion_factor = conversionFactor;
	}

	function updateItemNotes(index: number, notes: string): void {
		items.value[index].pos_notes = notes;
	}

	function updateItemDeliveryDate(index: number, date: string): void {
		items.value[index].pos_delivery_date = date;
	}

	function setCustomer(
		cust: {
			name: string;
			customer_name?: string;
			image?: string;
			mobile_no?: string;
			email_id?: string;
			customer_group?: string;
			territory?: string;
		} | null,
	): void {
		customer.value = cust;
	}

	function setItemTax(itemCode: string, taxTemplate: string, taxMap: Record<string, number>): void {
		const item = items.value.find((i: CartItem) => i.item_code === itemCode);
		if (item) {
			item.item_tax_template = taxTemplate;
			item.item_tax_map = taxMap;
		}
	}

	function setDiscount(type: "percentage" | "amount", value: number): void {
		if (type === "percentage") {
			discountPercentage.value = value;
			discountAmount.value = 0;
		} else {
			discountAmount.value = value;
			discountPercentage.value = 0;
		}
		ruleDiscountPercentage.value = 0;
		ruleDiscountAmount.value = 0;
		customerDiscountPercentage.value = 0;
	}

	function enterReturnMode(invoiceName: string, allowedItemCodes?: string[]): void {
		isReturnMode.value = true;
		returnAgainst.value = invoiceName;
		returnItemCodes.value = allowedItemCodes || items.value.map((i) => i.item_code);
	}

	function startReturn(source: {
		invoice: string;
		customer: { name: string; customer_name?: string };
		lines: Array<{
			item_code: string;
			item_name: string;
			rate: number;
			qty: number;
			uom: string;
			stock_uom?: string;
			serial_no?: string;
			batch_no?: string;
			gift_card?: string;
		}>;
		giftCardRefunds?: GiftCardRefund[];
		settlement?: ReturnSettlement | null;
	}): void {
		clearCart();
		enterReturnMode(
			source.invoice,
			source.lines.map((line) => line.item_code),
		);
		setCustomer(source.customer);
		for (const line of source.lines) {
			if (!(line.qty > 0)) continue;
			const added = addItemWithDetails(
				{
					item_code: line.item_code,
					item_name: line.item_name,
					rate: line.rate,
					uom: line.uom,
					stock_uom: line.stock_uom || line.uom,
				} as POSItem,
				line.qty,
				line.rate,
				line.uom,
				line.serial_no,
				line.batch_no,
			);
			if (added.success && line.gift_card) {
				items.value[items.value.length - 1].gift_card = line.gift_card;
			}
		}
		returnGiftCards.value = source.giftCardRefunds || [];
		returnSettlement.value = source.settlement || null;
		setGiftCardTender(returnGiftCards.value.length > 0 || items.value.some((row) => !!row.gift_card));
	}

	function exitReturnMode(): void {
		isReturnMode.value = false;
		returnAgainst.value = "";
		returnSettlement.value = null;
		returnItemCodes.value = [];
		clearCart();
	}

	function setLoyalty(points: number, amount: number): void {
		redeemLoyaltyPoints.value = true;
		loyaltyPoints.value = points;
		loyaltyAmount.value = amount;
	}

	function clearLoyalty(): void {
		redeemLoyaltyPoints.value = false;
		loyaltyPoints.value = 0;
		loyaltyAmount.value = 0;
	}

	function applyOffer(offer: POSOffer): void {
		if (!appliedOffers.value.find((o) => o.name === offer.name)) {
			appliedOffers.value.push(offer);
		}
		syncFreeItems();
	}

	function removeOffer(offerName: string): void {
		appliedOffers.value = appliedOffers.value.filter((o) => o.name !== offerName);
		syncFreeItems();
	}

	function applyCoupon(coupon: POSCoupon): void {
		appliedCoupon.value = coupon;
		couponCode.value = coupon.coupon_code || "";
		const linkedOffer = (coupon as Record<string, unknown>)._offer as POSOffer | undefined;
		if (linkedOffer && !appliedOffers.value.find((o) => o.name === linkedOffer.name)) {
			appliedOffers.value.push(linkedOffer);
			syncFreeItems();
		}
	}

	function removeCoupon(): void {
		if (appliedCoupon.value) {
			const linkedOfferName = (appliedCoupon.value as Record<string, unknown>).pos_offer as string;
			if (linkedOfferName) {
				appliedOffers.value = appliedOffers.value.filter((o) => o.name !== linkedOfferName);
			}
		}
		appliedCoupon.value = null;
		couponCode.value = "";
		syncFreeItems();
	}

	function syncFreeItems(): void {
		const eval_ = offerEvaluation.value;

		items.value = items.value.filter((i) => !i.pos_is_offer);

		for (const free of eval_.freeItems) {
			if (!free.item_code) continue;
			items.value.push({
				uid: nextRowId(),
				item_code: free.item_code,
				item_name: free.item_name,
				rate: normalizeItemRate(free.rate),
				qty: free.qty,
				uom: "",
				stock_uom: "",
				image: "",
				discount_percentage: free.rate === 0 ? 100 : 0,
				discount_amount: 0,
				serial_no: "",
				batch_no: "",
				actual_qty: 0,
				has_serial_no: false,
				has_batch_no: false,
				conversion_factor: 1,
				pos_is_offer: true,
				pos_is_replace: free.is_replace,
				pos_offers: free.offer_name,
				pos_offer_applied: true,
			} as CartItem);
		}
	}

	/**
	 * Replace the free lines a Product pricing rule generated.
	 *
	 * Kept separate from POS Offer free items (`pos_is_offer`), which are a
	 * different feature with its own lifecycle.
	 */
	function syncPricingRuleFreeItems(freeLines: FreeItemLine[]): void {
		const current = items.value
			.filter((i) => i.pos_is_free_item)
			.map((i) => `${i.item_code}:${i.qty}:${i.rate}:${i.pos_free_item_rule}`)
			.join("|");
		const incoming = freeLines
			.map((f) => `${f.item_code}:${f.qty}:${normalizeItemRate(f.rate)}:${f.pricing_rules}`)
			.join("|");
		if (current === incoming) return;

		items.value = items.value.filter((i) => !i.pos_is_free_item);

		for (const free of freeLines) {
			if (!free.item_code) continue;
			items.value.push({
				uid: nextRowId(),
				item_code: free.item_code,
				item_name: free.item_name || free.item_code,
				rate: normalizeItemRate(free.rate),
				qty: free.qty,
				uom: free.uom || free.stock_uom || "",
				stock_uom: free.stock_uom || free.uom || "",
				image: "",
				discount_percentage: 0,
				discount_amount: 0,
				serial_no: "",
				batch_no: "",
				actual_qty: 0,
				has_serial_no: false,
				has_batch_no: false,
				conversion_factor: free.conversion_factor || 1,
				pos_is_free_item: true,
				pos_free_item_rule: free.pricing_rules,
			} as CartItem);
		}
	}

	function buildPricingLines(): CartPricingLine[] {
		for (const item of items.value) {
			if (!item.uid) item.uid = nextRowId();
		}

		return items.value
			.filter(
				(item) =>
					!item.pos_is_free_item && !item.pos_is_offer && !isOrderLine(item) && item.qty !== 0,
			)
			.map((item) => ({
				row_id: item.uid as string,
				item_code: item.item_code,
				item_group: item.item_group,
				brand: item.brand as string | undefined,
				variant_of: item.variant_of,
				qty: item.qty,
				uom: item.uom || item.stock_uom,
				conversion_factor: item.conversion_factor || 1,
				rate: item.rate,
				price_list_rate: item.rate,
				warehouse: posStore.warehouse,
				pricing_rules: item.pos_pricing_rules?.length
					? JSON.stringify(item.pos_pricing_rules)
					: undefined,
			}));
	}

	let lastSnapshotRefresh = 0;
	const SNAPSHOT_TTL_MS = 5 * 60 * 1000;

	/**
	 * Cache the rule snapshot the offline engine needs. Called on POS boot and
	 * opportunistically after a server reconcile, so the cache is warm before the
	 * network drops. Throttled - rules change far slower than carts do.
	 */
	async function refreshPricingSnapshot(force = false): Promise<void> {
		if (!force && Date.now() - lastSnapshotRefresh < SNAPSHOT_TTL_MS) return;
		lastSnapshotRefresh = Date.now();
		await refreshPricingRuleSnapshot({
			pos_profile: posStore.profileName,
			company: posStore.companyName,
			price_list: posStore.sellingPriceList,
			currency: currency.value || posStore.currency,
		});
	}

	function applyPricingResult(result: ResolvedCartPricing): void {
		const byRow = new Map(result.updates.map((u) => [u.row_id, u]));

		for (const item of items.value) {
			if (item.pos_is_free_item || item.pos_is_offer) continue;
			const update = item.uid ? byRow.get(item.uid) : undefined;

			if (update && update.pricing_rules.length) {
				if (!item.pos_rate_overridden && update.price_list_rate) {
					item.rate = normalizeItemRate(update.price_list_rate);
				}
				item.discount_percentage = update.discount_percentage;
				item.discount_amount = update.discount_percentage ? 0 : update.discount_amount;
				item.pos_pricing_rules = update.pricing_rules;
			} else if (item.pos_pricing_rules?.length) {
				item.discount_percentage = 0;
				item.discount_amount = 0;
				item.pos_pricing_rules = [];
			}
		}

		syncPricingRuleFreeItems(result.free_lines);
		applyTransactionDiscount(result.invoice_updates);
		pricingSource.value = result.source;
	}

	function applyTransactionDiscount(update: ResolvedCartPricing["invoice_updates"]): void {
		applyDiscountOn.value = update.apply_discount_on || "Grand Total";

		if (update.from_pricing_rule) {
			discountPercentage.value = update.additional_discount_percentage;
			discountAmount.value = update.discount_amount;
			ruleDiscountPercentage.value = update.additional_discount_percentage;
			ruleDiscountAmount.value = update.discount_amount;
			return;
		}

		const ownsPercentage =
			ruleDiscountPercentage.value > 0 && discountPercentage.value === ruleDiscountPercentage.value;
		const ownsAmount = ruleDiscountAmount.value > 0 && discountAmount.value === ruleDiscountAmount.value;
		if (ownsPercentage || ownsAmount) {
			discountPercentage.value = 0;
			discountAmount.value = 0;
		}
		ruleDiscountPercentage.value = 0;
		ruleDiscountAmount.value = 0;
	}

	/** True while hydrate() assigns a snapshot: its values are already priced, so the watchers stay quiet. */
	let hydrating = false;
	/** A repricing was scheduled or in flight when the cart left the screen. */
	let pricingPending = false;
	let pricingRequestId = 0;

	/**
	 * Re-price the cart against the Pricing Rules.
	 *
	 * Debounced by the watcher below; safe to call directly (e.g. after loading a
	 * draft). Responses are tagged with a request id so a slow reply cannot
	 * overwrite a newer one.
	 */
	async function applyPricingRules(): Promise<void> {
		if (isReturnMode.value) return;

		const lines = buildPricingLines();
		if (!lines.length) {
			syncPricingRuleFreeItems([]);
			applyTransactionDiscount({
				additional_discount_percentage: 0,
				discount_amount: 0,
				apply_discount_on: "Grand Total",
				from_pricing_rule: false,
			});
			return;
		}

		const requestId = ++pricingRequestId;
		isPricingCart.value = true;
		try {
			const result = await resolveCartPricing({
				lines,
				context: {
					pos_profile: posStore.profileName,
					company: posStore.companyName,
					customer: customer.value?.name,
					customer_group: customer.value?.customer_group,
					territory: customer.value?.territory,
					price_list: cartPriceList.value,
					currency: currency.value || posStore.currency,
					conversion_rate: conversionRate.value,
					warehouse: posStore.warehouse,
					coupon_code: couponCode.value,
					posting_date: postingDate.value,
				},
			});

			if (requestId !== pricingRequestId) return; // superseded
			if (result.source === "unavailable") return; // leave prices as they are

			applyPricingResult(result);

			if (result.source === "server") {
				refreshPricingSnapshot().catch(() => {});
			}
		} finally {
			if (requestId === pricingRequestId) isPricingCart.value = false;
		}
	}

	const schedulePricingRules = debounce(() => {
		pricingPending = false;
		applyPricingRules().catch((error) => {
			console.error("Pricing rule reconciliation failed:", error);
		});
	}, 250);

	watch(
		() =>
			[
				customer.value?.name || "",
				couponCode.value,
				postingDate.value,
				posStore.sellingPriceList,
				items.value
					.filter((i) => !i.pos_is_free_item && !i.pos_is_offer)
					.map(
						(i) =>
							`${i.uid}:${i.item_code}:${i.qty}:${i.uom}:${i.rate}:${i.batch_no}:${i.serial_no}`,
					)
					.join("|"),
			].join("~"),
		() => {
			if (hydrating) return;
			pricingPending = true;
			schedulePricingRules();
		},
	);

	const effectivePriceList = ref("");
	const cartPriceList = computed(() => effectivePriceList.value || posStore.sellingPriceList);

	function customerPriceKey(): string {
		return posStore.forcePriceFromCustomerPriceList && customer.value?.name
			? `c:${customer.value.name}`
			: "";
	}

	function linePriceKey(item: CartItem): string {
		return item.pos_price_key ?? `|${item.uom || item.stock_uom}`;
	}

	function isOrderLine(item: CartItem): boolean {
		return !!(item.so_detail || item.quotation_item);
	}

	function isPriceListLine(item: CartItem): boolean {
		return (
			!isOrderLine(item) &&
			!item.pos_is_free_item &&
			!item.pos_is_offer &&
			!item.pos_rate_overridden &&
			!item.gift_card_issue &&
			!item.gift_card
		);
	}

	let priceListRequestId = 0;

	/**
	 * Re-price lines whose rate came from a different price list than the one the
	 * current customer resolves to. The server resolves the list (customer →
	 * customer group → profile); a missing price leaves the line at 0 and flags
	 * it "price unavailable" so checkout blocks instead of selling it free.
	 */
	async function applyCustomerPriceList(): Promise<void> {
		if (isReturnMode.value) return;
		const key = customerPriceKey();
		const stale = items.value.filter(
			(i) => isPriceListLine(i) && linePriceKey(i) !== `${key}|${i.uom || i.stock_uom}`,
		);
		if (!key) effectivePriceList.value = "";
		if (!stale.length) return;

		const requestId = ++priceListRequestId;
		if (!isOnline()) {
			const cached = customer.value as Record<string, unknown> | null;
			const cachedCustomerList = cached?.pos_price_list ?? cached?.default_price_list;
			for (const line of stale) {
				const profilePriced =
					!key || !cachedCustomerList || cachedCustomerList === posStore.sellingPriceList;
				const cachedItem = profilePriced ? await getCachedItemByCode(line.item_code) : null;
				if (requestId !== priceListRequestId) return;
				if (cachedItem && (line.uom || line.stock_uom) === cachedItem.stock_uom) {
					line.rate = normalizeItemRate(cachedItem.rate);
					line.pos_price_unavailable = false;
					line.pos_price_state = undefined;
					line.pos_price_key = `${key}|${line.uom || line.stock_uom}`;
				} else {
					line.pos_price_unavailable = true;
					line.pos_price_state = "needs_connection";
				}
			}
			return;
		}

		const result = await call<{ price_list: string; prices: Record<string, number | null> }>(
			"xpos.api.profile_rules.get_customer_line_prices",
			{
				pos_profile: posStore.profileName,
				customer: key ? customer.value?.name : undefined,
				posting_date: postingDate.value,
				lines: JSON.stringify(
					stale.map((i) => ({
						row_id: i.uid,
						item_code: i.item_code,
						uom: i.uom || i.stock_uom,
						qty: i.qty,
						batch_no: i.batch_no || undefined,
					})),
				),
			},
		);
		if (requestId !== priceListRequestId || !result) return;

		effectivePriceList.value = key ? result.price_list : "";
		for (const line of stale) {
			if (!items.value.includes(line) || !isPriceListLine(line)) continue;
			const price = line.uid ? result.prices[line.uid] : undefined;
			const unavailable = price === null || price === undefined;
			line.rate = unavailable ? 0 : normalizeItemRate(price);
			line.pos_price_unavailable = unavailable;
			line.pos_price_state = unavailable ? "no_price" : undefined;
			line.pos_price_key = `${key}|${line.uom || line.stock_uom}`;
		}
	}

	const scheduleCustomerPriceList = debounce(() => {
		applyCustomerPriceList().catch((error) => {
			console.error("Customer price list repricing failed:", error);
		});
	}, 150);

	if (typeof window !== "undefined") {
		window.addEventListener("online", () => {
			if (items.value.some((i) => i.pos_price_state === "needs_connection"))
				scheduleCustomerPriceList();
		});
	}

	const repriceReview = ref<RepriceResponse | null>(null);
	const offerConflict = ref(false);

	function applyServerRepricing(response: RepriceResponse): void {
		const key = customerPriceKey();
		for (const change of response.lines) {
			const item =
				(change.row_id && items.value.find((i) => i.uid === change.row_id)) ||
				items.value[change.index];
			if (!item || item.item_code !== change.item_code || change.rate === null) continue;
			item.pos_repriced_from = change.quoted_rate;
			if (change.price_list_rate !== null) item.rate = normalizeItemRate(change.price_list_rate);
			item.discount_percentage = change.discount_percentage || 0;
			item.discount_amount = item.discount_percentage ? 0 : change.discount_amount || 0;
			item.pos_price_unavailable = false;
			item.pos_price_state = undefined;
			// Priced by the server for this customer; the price-list watcher must not undo it.
			item.pos_price_key = `${key}|${item.uom || item.stock_uom}`;
		}
		const hasOfferDiscount = offerItemDiscountTotal.value > 0 || offerGrandTotalDiscountPct.value > 0;
		if (response.discount_changed && !hasOfferDiscount) {
			discountPercentage.value = response.additional_discount_percentage || 0;
			discountAmount.value = discountPercentage.value ? 0 : response.discount_amount || 0;
		}
		offerConflict.value = !!response.offer_conflict && hasOfferDiscount;
		repriceReview.value = response;
	}

	function acknowledgeRepricing(): void {
		repriceReview.value = null;
		for (const item of items.value) item.pos_repriced_from = undefined;
	}

	watch(
		() =>
			[
				customerPriceKey(),
				items.value
					.filter(isPriceListLine)
					.map((i) => `${i.uid}:${i.uom}:${linePriceKey(i)}`)
					.join("|"),
			].join("~"),
		() => {
			if (hydrating) return;
			pricingPending = true;
			scheduleCustomerPriceList();
		},
	);

	function customerDiscountRate(): number {
		if (isReturnMode.value || !posStore.applyCustomerDiscount) return 0;
		const rate = Number((customer.value as Record<string, unknown> | null)?.discount || 0);
		const cap = Number(posStore.maxDiscountAllowed || 0);
		return cap > 0 ? Math.min(rate, cap) : rate;
	}

	/**
	 * Apply the customer's Discount (%) as the invoice discount.
	 *
	 * Precedence: a pricing-rule transaction discount or a grand-total offer owns
	 * the invoice discount; a manual discount replaces the customer one. The
	 * value is assigned, never added, so restores and recalculations cannot stack it.
	 */
	function syncCustomerDiscount(): void {
		const owned =
			customerDiscountPercentage.value > 0 &&
			discountPercentage.value === customerDiscountPercentage.value &&
			!discountAmount.value;
		const target = customerDiscountRate();
		const ruleOwned =
			ruleDiscountPercentage.value > 0 ||
			ruleDiscountAmount.value > 0 ||
			offerGrandTotalDiscountPct.value > 0;

		if (!owned) {
			customerDiscountPercentage.value = 0;
			// A restored draft that already carries exactly this discount is still the customer's.
			if (target && !ruleOwned && !discountAmount.value && discountPercentage.value === target) {
				customerDiscountPercentage.value = target;
				return;
			}
			if (discountPercentage.value || discountAmount.value) return;
		}

		if (!target || ruleOwned) {
			if (owned) discountPercentage.value = 0;
			customerDiscountPercentage.value = 0;
			return;
		}
		discountPercentage.value = target;
		customerDiscountPercentage.value = target;
	}

	watch(
		() =>
			[
				customer.value?.name || "",
				(customer.value as Record<string, unknown> | null)?.discount ?? "",
				posStore.applyCustomerDiscount,
				posStore.maxDiscountAllowed,
				ruleDiscountPercentage.value,
				ruleDiscountAmount.value,
				offerGrandTotalDiscountPct.value,
				discountPercentage.value,
				discountAmount.value,
				isReturnMode.value,
			].join("~"),
		() => {
			if (hydrating) return;
			syncCustomerDiscount();
		},
	);

	/** Lines checkout must refuse: unresolved prices, and zero-price lines the profile does not allow. */
	const pricingIssues = computed<string[]>(() => {
		if (isReturnMode.value) return [];
		const issues: string[] = [];
		if (repriceReview.value) {
			issues.push(__("Prices changed. Review the updated prices before taking payment."));
		}
		if (
			offerConflict.value &&
			(offerItemDiscountTotal.value > 0 || offerGrandTotalDiscountPct.value > 0)
		) {
			issues.push(
				__(
					"A pricing rule sets this sale's invoice discount, which cannot be combined with POS Offers. Remove the offers to continue.",
				),
			);
		}
		let saleLines = 0;
		for (const item of items.value) {
			if (item.pos_is_free_item || item.pos_is_offer || item.gift_card_issue || item.gift_card)
				continue;
			saleLines++;
			if (item.pos_price_unavailable && !item.pos_rate_overridden) {
				const name = item.item_name || item.item_code;
				issues.push(
					item.pos_price_state === "needs_connection"
						? __("{0}: connect to the server to get this customer's price", [name])
						: __("{0}: no price is configured in price list {1}", [name, cartPriceList.value]),
				);
				continue;
			}
			const netRate = item.discount_percentage
				? item.rate * (1 - item.discount_percentage / 100)
				: item.rate - (item.discount_amount || 0);
			if (netRate <= 0 && !posStore.allowZeroRatedItems) {
				issues.push(
					__("{0} has a zero price, which this POS Profile does not allow", [
						item.item_name || item.item_code,
					]),
				);
			}
		}
		if (saleLines && !issues.length && !posStore.allowZeroRatedItems && grandTotal.value <= 0) {
			issues.push(__("This sale totals zero, which this POS Profile does not allow"));
		}
		return issues;
	});

	/**
	 * Tracked lines still missing their serial or batch. A missing serial blocks checkout (the
	 * server always rejects it); a missing batch only warns, since ERPNext can pick one itself.
	 */
	const pendingRequirements = computed(() => {
		if (isReturnMode.value) return [];
		const pending: {
			index: number;
			uid?: string;
			kind: "serial" | "batch";
			blocking: boolean;
			message: string;
		}[] = [];
		items.value.forEach((item, index) => {
			if (item.pos_is_free_item || item.gift_card_issue) return;
			const name = item.item_name || item.item_code;
			if (item.has_serial_no && !item.serial_no) {
				pending.push({
					index,
					uid: item.uid,
					kind: "serial",
					blocking: true,
					message: __("{0}: choose a serial number", [name]),
				});
			} else if (item.has_batch_no && !item.batch_no) {
				pending.push({
					index,
					uid: item.uid,
					kind: "batch",
					blocking: false,
					message: __("{0}: no batch chosen", [name]),
				});
			}
		});
		return pending;
	});

	/** Everything that stops this sale being paid: pricing issues plus missing serial numbers. */
	/** Serial numbers this cart shares with another open cart: only one of them can sell it. */
	const serialConflicts = computed<string[]>(() => {
		const claims = foreignClaimsProvider();
		const out: string[] = [];
		for (const line of items.value) {
			for (const serial of splitSerials(line.serial_no)) {
				const cart = claims.serialCart(serial);
				if (cart) out.push(__("Serial {0} is already in {1}", [serial, cart]));
			}
		}
		return out;
	});

	const checkoutBlockers = computed<string[]>(() => [
		...pricingIssues.value,
		...serialConflicts.value,
		...pendingRequirements.value.filter((r) => r.blocking).map((r) => r.message),
	]);

	/** Fill in a tracked line's missing serial numbers / batch, keeping its price and discounts. */
	function resolveLineTracking(
		index: number,
		tracking: { serials?: string[]; batch?: string; batches?: BatchInfo[] },
	): { success: boolean; message?: string } {
		const line = items.value[index];
		if (!line) return { success: false, message: __("Item not found") };
		const serials = tracking.serials || [];
		const taken = serials.find((serial) => foreignClaimsProvider().serialCart(serial));
		if (taken) {
			return {
				success: false,
				message: __("Serial {0} is already in {1}", [
					taken,
					foreignClaimsProvider().serialCart(taken),
				]),
			};
		}
		const lineQty = Math.abs(line.qty);
		const needsSerials = !!line.has_serial_no && !line.serial_no;
		if (needsSerials && serials.length !== lineQty) {
			return {
				success: false,
				message: __("Choose {0} serial numbers for {1}", [String(lineQty), line.item_name]),
			};
		}
		if (needsSerials && lineQty > 1 && line.discount_amount) {
			return {
				success: false,
				message: __(
					"Remove the line discount on {0}, choose the serials, then add the discount again.",
					[line.item_name],
				),
			};
		}

		const batch = tracking.batch ?? line.batch_no ?? "";
		const previousBatch = line.batch_no;
		line.batch_no = batch;
		if (batch && batch !== previousBatch && !isReturnMode.value) {
			const check = checkAvailability(
				{ ...line, batches: tracking.batches ?? line.batches },
				line.qty,
				line.conversion_factor || 1,
				batch,
				stockQtyOf(line),
			);
			if (!check.allowed) {
				line.batch_no = previousBatch;
				return { success: false, message: check.message };
			}
		}

		if (needsSerials) {
			const sign = line.qty < 0 ? -1 : 1;
			const copies = serials
				.slice(1)
				.map((serial) => ({ ...line, uid: nextRowId(), qty: sign, serial_no: serial }));
			line.qty = sign;
			line.serial_no = serials[0];
			items.value.splice(index + 1, 0, ...copies);
		}
		return { success: true };
	}

	function clearAllDiscounts(): void {
		discountPercentage.value = 0;
		discountAmount.value = 0;
		ruleDiscountPercentage.value = 0;
		ruleDiscountAmount.value = 0;
		for (const item of items.value) {
			if (!item.pos_is_offer) {
				item.discount_percentage = 0;
				item.discount_amount = 0;
				item.pos_pricing_rules = [];
			}
		}
		appliedCoupon.value = null;
		couponCode.value = "";
		appliedOffers.value = [];
		items.value = items.value.filter((i) => !i.pos_is_offer && !i.pos_is_free_item);
	}

	function addPayment(modeOfPayment: string, amount: number): void {
		const existing = payments.value.find((p) => p.mode_of_payment === modeOfPayment);
		if (existing) {
			existing.amount += amount;
		} else {
			payments.value.push({ mode_of_payment: modeOfPayment, amount });
		}
	}

	function setPayments(paymentList: InvoicePayment[]): void {
		payments.value = paymentList;
	}

	function clearPayments(): void {
		payments.value = [];
		changeLegs.value = [];
		changeAmount.value = 0;
	}

	function setChangeLegs(legs: InvoiceChangeLeg[]): void {
		changeLegs.value = legs;
	}

	function setChangeAmount(amount: number): void {
		changeAmount.value = amount;
	}

	function setCurrency(curr: string, rate: number): void {
		currency.value = curr;
		conversionRate.value = rate;
	}

	/** Stable identity of the cart on screen. Async work captures it before it awaits. */
	const cartId = ref(newCartId());
	/** Bumped whenever the cart's contents are replaced, so a late response can tell it is stale. */
	const cartEpoch = ref(0);

	function captureCart(): CartToken {
		return { cartId: cartId.value, epoch: cartEpoch.value };
	}

	function isCurrentCart(token: CartToken | null | undefined): boolean {
		return !!token && token.cartId === cartId.value && token.epoch === cartEpoch.value;
	}

	function invalidateInFlight(): void {
		cartEpoch.value += 1;
		pricingRequestId += 1;
		priceListRequestId += 1;
		isPricingCart.value = false;
	}

	function clearCart(): void {
		invalidateInFlight();
		invoiceLocalId = "";
		items.value = [];
		effectivePriceList.value = "";
		repriceReview.value = null;
		offerConflict.value = false;
		selectedCartIndex.value = -1;
		discountPercentage.value = 0;
		discountAmount.value = 0;
		ruleDiscountPercentage.value = 0;
		ruleDiscountAmount.value = 0;
		customerDiscountPercentage.value = 0;
		applyDiscountOn.value = "Grand Total";
		pricingSource.value = "server";
		clearLoyalty();
		appliedOffers.value = [];
		appliedCoupon.value = null;
		couponCode.value = "";
		writeOffAmount.value = 0;
		orderNotes.value = "";
		deliveryDate.value = "";
		sourceOrder.value = null;
		sourceQuotation.value = "";
		postingDate.value = nowDate();
		salesPerson.value = "";
		payments.value = [];
		changeLegs.value = [];
		changeAmount.value = 0;
		currentDraftName.value = "";
		currentDraftModified.value = "";
		currency.value = "";
		conversionRate.value = 1;
		selectedDeliveryCharge.value = null;
		giftCardTender.value = false;
		returnGiftCards.value = [];
		returnSettlement.value = null;
	}

	function clearAll(): void {
		clearCart();
		customer.value = null;
		showPaymentDialog.value = false;
		isReturnMode.value = false;
		returnAgainst.value = "";
		returnItemCodes.value = [];
		const posStore = usePosStore();
		if (posStore.defaultCustomer) {
			const name = String(posStore.defaultCustomer);
			customer.value = {
				name,
				customer_name: name,
			};
		}
	}

	function openPaymentDialog(): { success: boolean; message: string } {
		if (isEmpty.value) return { success: false, message: __("Add items to pay") };
		if (!customer.value) return { success: false, message: __("Select a customer first") };
		const blocking = pendingRequirements.value.filter((r) => r.blocking);
		if (blocking.length) return { success: false, message: blocking.map((r) => r.message).join("\n") };
		showPaymentDialog.value = true;
		return { success: true, message: "" };
	}

	function closePaymentDialog(): void {
		showPaymentDialog.value = false;
	}

	async function fetchDraftInvoices(scope: "shift" | "profile" = "shift"): Promise<OpenTab[]> {
		try {
			isLoadingDrafts.value = true;
			const result = await call<OpenTab[]>("xpos.api.invoices.get_draft_invoices", {
				pos_opening_shift: posStore.posOpeningShift?.name || "",
				scope,
			});
			return result || [];
		} catch (error) {
			console.error("Error fetching draft invoices:", error);
			return [];
		} finally {
			isLoadingDrafts.value = false;
		}
	}

	async function loadDraftInvoice(draftName: string): Promise<boolean> {
		try {
			const result = await call<any>("xpos.api.invoices.get_invoice_details", {
				invoice_name: draftName,
			});

			if (!result) {
				return false;
			}

			clearCart();
			const token = captureCart();

			postingDate.value = posStore.allowChangePostingDate
				? toDateOrNow(result.posting_date)
				: nowDate();

			if (result.customer) {
				customer.value = {
					name: result.customer,
					customer_name: result.customer_name || result.customer,
				};
			}

			if (result.items && Array.isArray(result.items)) {
				const posStore = usePosStore();
				const warehouse = posStore.warehouse || "";

				const { useItemStore } = await import("@/stores/itemStore");
				const itemStore = useItemStore();
				if (!isCurrentCart(token)) return false;
				const inMemoryMap = new Map<string, number>(
					itemStore.items.map((i: POSItem) => [i.item_code, i.actual_qty ?? 0]),
				);

				const loaded: CartItem[] = [];
				for (const item of result.items) {
					let actualQty: number = inMemoryMap.get(item.item_code) ?? -1;

					if (actualQty < 0) {
						if (warehouse) {
							const stockEntry = await getCachedStockForItem(warehouse, item.item_code);
							if (stockEntry) {
								actualQty = stockEntry.actual_qty;
							}
						}

						if (actualQty < 0) {
							const cachedItem = await getCachedItemByCode(item.item_code);
							actualQty = cachedItem?.actual_qty ?? 0;
						}
					}

					loaded.push({
						uid: nextRowId(),
						item_code: item.item_code,
						item_name: item.item_name,
						local_item_name: item.local_item_name,
						rate: normalizeItemRate(item.price_list_rate || item.rate || 0),
						qty: item.qty || 1,
						uom: item.uom || item.stock_uom || "",
						stock_uom: item.stock_uom || item.uom || "",
						image: "",
						discount_percentage: item.discount_percentage || 0,
						discount_amount: item.discount_amount || 0,
						serial_no: item.serial_no || "",
						batch_no: item.batch_no || "",
						actual_qty: actualQty,
						is_stock_item: item.is_stock_item,
						has_serial_no: item.has_serial_no || false,
						has_batch_no: item.has_batch_no || false,
						conversion_factor: 1,
						pos_notes: item.additional_notes || "",
						pos_delivery_date: item.delivery_date || "",
						pos_is_free_item: !!item.is_free_item,
						pos_free_item_rule: item.is_free_item ? parseRuleName(item.pricing_rules) : undefined,
						pos_pricing_rules: parsePricingRules(item.pricing_rules),
					} as CartItem);
				}
				if (!isCurrentCart(token)) return false;
				items.value.push(...loaded);
			}

			if (result.additional_discount_percentage) {
				discountPercentage.value = result.additional_discount_percentage;
			}
			if (result.discount_amount) {
				discountAmount.value = result.discount_amount;
			}
			if (result.pos_notes) {
				orderNotes.value = result.pos_notes;
			}
			if (result.pos_delivery_date) {
				deliveryDate.value = result.pos_delivery_date;
			}
			if (result.sales_person) {
				salesPerson.value = result.sales_person;
			}
			if (result.pos_delivery_charges) {
				selectedDeliveryCharge.value = {
					name: result.pos_delivery_charges,
					label: result.pos_delivery_charges_label || result.pos_delivery_charges,
					rate: Number(result.pos_delivery_charges_rate || 0),
					default_rate: Number(result.pos_delivery_charges_rate || 0),
				};
			}
			currentDraftName.value = draftName;
			currentDraftModified.value = result.modified || "";

			return true;
		} catch (error) {
			console.error("Error loading draft invoice:", error);
			return false;
		}
	}

	function openDraftDialog(): void {
		showDraftDialog.value = true;
	}

	function closeDraftDialog(): void {
		showDraftDialog.value = false;
	}

	function loadFromInvoice(invoiceData: {
		customer: string;
		customer_name: string;
		items: Array<{
			item_code: string;
			item_name: string;
			local_item_name?: string;
			qty: number;
			rate: number;
			price_list_rate?: number;
			uom: string;
			stock_uom?: string;
			discount_percentage?: number;
			discount_amount?: number;
			serial_no?: string;
			batch_no?: string;
		}>;
	}): void {
		clearCart();
		customer.value = {
			name: invoiceData.customer,
			customer_name: invoiceData.customer_name,
		};
		for (const item of invoiceData.items) {
			items.value.push({
				uid: nextRowId(),
				item_code: item.item_code,
				item_name: item.item_name,
				local_item_name: item.local_item_name,
				rate: normalizeItemRate(item.price_list_rate || item.rate || 0),
				qty: item.qty || 1,
				uom: item.uom || item.stock_uom || "",
				stock_uom: item.stock_uom || item.uom || "",
				image: "",
				discount_percentage: item.discount_percentage || 0,
				discount_amount: item.discount_amount || 0,
				serial_no: item.serial_no || "",
				batch_no: item.batch_no || "",
				actual_qty: 0,
				has_serial_no: false,
				has_batch_no: false,
				conversion_factor: 1,
			} as CartItem);
		}
	}

	function loadOrderLines(source: OrderForCart): void {
		clearCart();
		customer.value = { name: source.customer, customer_name: source.customer_name };
		for (const line of source.items) {
			items.value.push({
				uid: nextRowId(),
				item_code: line.item_code,
				item_name: line.item_name,
				rate: normalizeItemRate(line.price_list_rate || line.rate || 0),
				qty: line.qty,
				uom: line.uom || line.stock_uom,
				stock_uom: line.stock_uom || line.uom,
				image: "",
				discount_percentage: line.discount_percentage || 0,
				discount_amount: 0,
				actual_qty: 0,
				has_serial_no: false,
				has_batch_no: false,
				conversion_factor: line.conversion_factor || 1,
				sales_order: line.sales_order,
				so_detail: line.so_detail,
				quotation: line.quotation,
				quotation_item: line.quotation_item,
			} as CartItem);
		}
	}

	function loadSalesOrder(order: OrderForCart): void {
		loadOrderLines(order);
		sourceOrder.value = { name: order.name, deposit: order.advance || 0 };
	}

	function loadQuotation(quotation: OrderForCart): void {
		loadOrderLines(quotation);
		sourceQuotation.value = quotation.name;
	}

	/** The idempotency identity of this cart's sale, or "" before checkout has started. */
	function currentLocalId(): string {
		return invoiceLocalId;
	}

	/**
	 * Everything a cart owns, as plain data. An allow-list: computed caches, the one-shot gift
	 * card codes and dialog flags are deliberately left out.
	 */
	function snapshot(): CartSnapshot {
		const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
		return {
			v: 1,
			cartId: cartId.value,
			localId: invoiceLocalId,
			pricingDirty: pricingPending || isPricingCart.value,
			items: copy(items.value),
			selectedCartIndex: selectedCartIndex.value,
			customer: copy(customer.value),
			discountPercentage: discountPercentage.value,
			discountAmount: discountAmount.value,
			ruleDiscountPercentage: ruleDiscountPercentage.value,
			ruleDiscountAmount: ruleDiscountAmount.value,
			customerDiscountPercentage: customerDiscountPercentage.value,
			applyDiscountOn: applyDiscountOn.value,
			appliedOffers: copy(appliedOffers.value),
			appliedCoupon: copy(appliedCoupon.value),
			couponCode: couponCode.value,
			redeemLoyaltyPoints: redeemLoyaltyPoints.value,
			loyaltyPoints: loyaltyPoints.value,
			loyaltyAmount: loyaltyAmount.value,
			orderNotes: orderNotes.value,
			deliveryDate: deliveryDate.value,
			postingDate: postingDate.value,
			salesPerson: salesPerson.value,
			writeOffAmount: writeOffAmount.value,
			selectedDeliveryCharge: copy(selectedDeliveryCharge.value),
			currency: currency.value,
			conversionRate: conversionRate.value,
			isReturnMode: isReturnMode.value,
			returnAgainst: returnAgainst.value,
			returnItemCodes: copy(returnItemCodes.value),
			returnGiftCards: copy(returnGiftCards.value),
			returnSettlement: copy(returnSettlement.value),
			giftCardTender: giftCardTender.value,
			sourceOrder: copy(sourceOrder.value),
			sourceQuotation: sourceQuotation.value,
			currentDraftName: currentDraftName.value,
			currentDraftModified: currentDraftModified.value,
			payments: copy(payments.value),
			changeLegs: copy(changeLegs.value),
			changeAmount: changeAmount.value,
			effectivePriceList: effectivePriceList.value,
			pricingSource: pricingSource.value,
			repriceReview: copy(repriceReview.value),
			offerConflict: offerConflict.value,
		};
	}

	/** Put a snapshot on screen. Cancels in-flight work for the cart it replaces. */
	function hydrate(snap: CartSnapshot): void {
		hydrating = true;
		invalidateInFlight();
		cartId.value = snap.cartId;
		invoiceLocalId = snap.localId || "";
		items.value = snap.items;
		selectedCartIndex.value = snap.selectedCartIndex;
		customer.value = snap.customer;
		discountPercentage.value = snap.discountPercentage;
		discountAmount.value = snap.discountAmount;
		ruleDiscountPercentage.value = snap.ruleDiscountPercentage;
		ruleDiscountAmount.value = snap.ruleDiscountAmount;
		customerDiscountPercentage.value = snap.customerDiscountPercentage;
		applyDiscountOn.value = snap.applyDiscountOn;
		appliedOffers.value = snap.appliedOffers;
		appliedCoupon.value = snap.appliedCoupon;
		couponCode.value = snap.couponCode;
		redeemLoyaltyPoints.value = snap.redeemLoyaltyPoints;
		loyaltyPoints.value = snap.loyaltyPoints;
		loyaltyAmount.value = snap.loyaltyAmount;
		orderNotes.value = snap.orderNotes;
		deliveryDate.value = snap.deliveryDate;
		postingDate.value = snap.postingDate;
		salesPerson.value = snap.salesPerson;
		writeOffAmount.value = snap.writeOffAmount;
		selectedDeliveryCharge.value = snap.selectedDeliveryCharge;
		currency.value = snap.currency;
		conversionRate.value = snap.conversionRate;
		isReturnMode.value = snap.isReturnMode;
		returnAgainst.value = snap.returnAgainst;
		returnItemCodes.value = snap.returnItemCodes;
		returnGiftCards.value = snap.returnGiftCards;
		returnSettlement.value = snap.returnSettlement ?? null;
		giftCardTender.value = snap.giftCardTender;
		sourceOrder.value = snap.sourceOrder;
		sourceQuotation.value = snap.sourceQuotation;
		currentDraftName.value = snap.currentDraftName;
		currentDraftModified.value = snap.currentDraftModified;
		payments.value = snap.payments;
		changeLegs.value = snap.changeLegs;
		changeAmount.value = snap.changeAmount;
		effectivePriceList.value = snap.effectivePriceList;
		pricingSource.value = snap.pricingSource;
		repriceReview.value = snap.repriceReview;
		offerConflict.value = snap.offerConflict;
		showPaymentDialog.value = false;
		pricingPending = false;
		// Watchers run before the next tick; once it has passed, real edits count again.
		void nextTick().then(() => {
			hydrating = false;
			if (snap.pricingDirty) {
				pricingPending = true;
				schedulePricingRules();
				scheduleCustomerPriceList();
			}
		});
	}

	/** A cart with a different identity and nothing in it, with the default customer seeded. */
	function startNewCart(id: string = newCartId()): void {
		clearAll();
		cartId.value = id;
	}

	let invoiceLocalId = "";
	function getInvoiceData(posProfile: string, posOpeningShift: string): InvoiceData {
		const data: InvoiceData = {
			local_id: invoiceLocalId || (invoiceLocalId = newInvoiceId()),
			pos_profile: posProfile,
			customer: customer.value?.name || "",
			items: items.value.map(
				(item: CartItem): InvoiceItem => ({
					row_id: item.uid,
					item_code: item.item_code,
					item_name: item.item_name,
					local_item_name: item.local_item_name,
					qty: item.qty,
					rate: normalizeItemRate(item.rate),
					price_list_rate: normalizeItemRate(item.rate),
					uom: item.uom || item.stock_uom,
					discount_percentage: item.discount_percentage,
					discount_amount: item.discount_amount,
					serial_no: item.serial_no,
					batch_no: item.batch_no,
					item_tax_template: item.item_tax_template,
					additional_notes: item.pos_notes,
					delivery_date: item.pos_delivery_date,
					offers: item.pos_offers,
					is_offer: item.pos_is_offer,
					is_replace: item.pos_is_replace,
					is_free_item: item.pos_is_free_item ? 1 : undefined,
					pricing_rules: item.pos_free_item_rule,
					gift_card_issue:
						item.gift_card_issue || item.item_code === posStore.giftCards?.item ? 1 : undefined,
					gift_card: item.gift_card,
					sales_order: item.sales_order,
					so_detail: item.so_detail,
					quotation: item.quotation,
					quotation_item: item.quotation_item,
				}),
			),
			pos_opening_shift: posOpeningShift,
			posting_date: posStore.allowChangePostingDate ? postingDate.value || nowDate() : nowDate(),
			additional_discount_percentage: discountPercentage.value,
			discount_amount: discountAmount.value,
			apply_discount_on: applyDiscountOn.value,
		};

		const _hasOfferDisc = offerItemDiscountTotal.value > 0 || offerGrandTotalDiscountPct.value > 0;
		if (
			!_hasOfferDisc &&
			customerDiscountPercentage.value > 0 &&
			discountPercentage.value === customerDiscountPercentage.value
		) {
			// Lets the server check it against the customer's own Discount (%).
			data.discount_source = "customer";
		}
		if (_hasOfferDisc) {
			let totalDisc = offerItemDiscountTotal.value;
			let remaining = subtotal.value + taxAmount.value - totalDisc;

			if (offerGrandTotalDiscountPct.value > 0) {
				const gtAmt = (remaining * offerGrandTotalDiscountPct.value) / 100;
				totalDisc += gtAmt;
				remaining -= gtAmt;
			}

			if (discountPercentage.value > 0) {
				totalDisc += (remaining * discountPercentage.value) / 100;
			} else if (discountAmount.value > 0) {
				totalDisc += discountAmount.value;
			}

			data.discount_amount = Math.round(totalDisc * 100) / 100;
			data.additional_discount_percentage = 0;
			// the amount above is worked out on the grand total
			data.apply_discount_on = "Grand Total";
		}

		if (currentDraftName.value) {
			data.name = currentDraftName.value;
			if (currentDraftModified.value) {
				data.modified = currentDraftModified.value;
			}
		}

		if (payments.value.length > 0) {
			data.payments = payments.value;
		}

		if (changeAmount.value > 0) {
			data.change_amount = changeAmount.value;
		}

		if (changeLegs.value.length > 0) {
			data.pos_change_legs = changeLegs.value;
		}

		if (orderNotes.value) data.pos_notes = orderNotes.value;
		if (deliveryDate.value) data.pos_delivery_date = deliveryDate.value;
		if (salesPerson.value) data.sales_person = salesPerson.value;

		if (redeemLoyaltyPoints.value) {
			data.redeem_loyalty_points = true;
			data.loyalty_points = loyaltyPoints.value;
			data.loyalty_amount = loyaltyAmount.value;
		}

		if (isReturnMode.value && returnAgainst.value) {
			data.is_return = true;
			data.return_against = returnAgainst.value;
		}

		if (writeOffAmount.value > 0) {
			data.write_off_amount = writeOffAmount.value;
		}

		if (currency.value && conversionRate.value !== 1) {
			data.currency = currency.value;
			data.conversion_rate = conversionRate.value;
		}

		if (appliedCoupon.value) {
			data.coupons = JSON.stringify([appliedCoupon.value.name]);
			data.coupons_detail = [
				{
					coupon: appliedCoupon.value.name,
					coupon_code: appliedCoupon.value.coupon_code || couponCode.value,
					type: (appliedCoupon.value as Record<string, unknown>).coupon_type || "Promotional",
					pos_offer: (appliedCoupon.value as Record<string, unknown>).pos_offer || "",
					applied: 1,
					customer: customer.value?.name || "",
				},
			];
		}

		if (firedOffers.value.length > 0) {
			data.offers = JSON.stringify(firedOffers.value.map((o) => o.name));
			data.offers_detail = firedOffers.value.map((o) => ({
				offer_name: o.name,
				offer:
					(o as Record<string, unknown>).offer || (o as Record<string, unknown>).offer_type || "",
				apply_on: o.apply_on || "",
				offer_applied: 1,
				coupon_based: (o as Record<string, unknown>).coupon_based ? 1 : 0,
			}));
		}

		if (selectedDeliveryCharge.value && posStore.useDeliveryCharges && !isReturnMode.value) {
			data.pos_delivery_charges = selectedDeliveryCharge.value.name;
			data.pos_delivery_charges_rate = selectedDeliveryCharge.value.rate;
		}

		return data;
	}

	function getReceiptSnapshot(invoiceName: string, cashier = ""): ReceiptSnapshot {
		const snapshotItems = items.value.map((item: CartItem) => {
			const gross = item.qty * item.rate;
			const discount = lineDiscount(item);
			return {
				item_code: item.item_code,
				item_name: item.local_item_name || item.item_name,
				qty: item.qty,
				rate: item.rate,
				amount: Math.round(gross * 100) / 100,
				uom: item.uom || item.stock_uom,
				discount_percentage: item.discount_percentage,
				discount_amount: Math.round(discount * 100) / 100,
				price_list_rate: item.rate,
				serial_no: item.serial_no,
				batch_no: item.batch_no,
				pos_notes: item.pos_notes,
			};
		});

		const itemDiscountTotal = snapshotItems.reduce((sum, it) => sum + (it.discount_amount || 0), 0);
		const totalDiscount = Math.round((itemDiscountTotal + additionalDiscount.value) * 100) / 100;
		const totalQty = items.value.reduce((sum: number, item: CartItem) => sum + item.qty, 0);
		const paid = totalPayments.value;
		const change = paid - grandTotal.value;

		return {
			name: invoiceName,
			posting_date: postingDate.value || nowDate(),
			posting_time: new Date().toTimeString().slice(0, 8),
			is_return: isReturnMode.value,
			cashier,
			customer_name: customerName.value,
			items: snapshotItems,
			taxes: calculatedTaxes.value.map((t) => ({
				description: t.description,
				rate: t.rate,
				amount: t.amount,
				included_in_print_rate: !!t.included_in_print_rate,
			})),
			payments: payments.value
				.filter((p) => p.amount)
				.map((p) => ({
					mode_of_payment: p.mode_of_payment,
					amount: p.amount,
					...(p.pos_tender_currency
						? {
								currency: p.pos_tender_currency,
								native_amount: p.pos_tender_amount,
								exchange_rate: p.pos_exchange_rate,
								rate_date: posStore.tenderModeFor(p.mode_of_payment)?.rate_date || "",
							}
						: {}),
				})),
			subtotal: Math.round(subtotal.value * 100) / 100,
			total_discount: totalDiscount,
			// After a Net Total discount the net is what is left once the discount is off, as in ERPNext.
			net_total: discountOnNetTotal.value
				? Math.round((taxBreakdown.value.netTotal - taxBreakdown.value.netDiscount) * 100) / 100
				: Math.round((subtotal.value - includedTaxAmount.value) * 100) / 100,
			grand_total: grandTotal.value,
			total_qty: totalQty,
			change: change > 0.01 && !isReturnMode.value ? Math.round(change * 100) / 100 : 0,
			change_legs: changeLegs.value.length ? changeLegs.value : undefined,
			currency: currency.value || posStore.currency || undefined,
			notes: orderNotes.value || undefined,
		};
	}

	function setDeliveryCharge(charge: DeliveryCharge | null): void {
		selectedDeliveryCharge.value = charge;
	}

	return {
		serialCartElsewhere: (serial: string) => foreignClaimsProvider().serialCart(serial),
		setForeignClaims,
		serialConflicts,
		cartId,
		cartEpoch,
		captureCart,
		isCurrentCart,
		snapshot,
		hydrate,
		startNewCart,
		currentLocalId,
		items,
		customer,
		returnGiftCards,
		returnSettlement,
		returnRefund,
		giftCardTender,
		isGiftCardSale,
		addGiftCardLine,
		setGiftCardTender,
		issuedGiftCards,
		showIssuedGiftCards,
		dismissIssuedGiftCards,
		discountPercentage,
		discountAmount,
		showPaymentDialog,
		isReturnMode,
		returnAgainst,
		returnItemCodes,
		orderNotes,
		deliveryDate,
		sourceOrder,
		sourceQuotation,
		orderDeposit,
		depositApplied,
		loadSalesOrder,
		loadQuotation,
		postingDate,
		writeOffAmount,
		salesPerson,
		redeemLoyaltyPoints,
		loyaltyPoints,
		loyaltyAmount,
		appliedOffers,
		appliedCoupon,
		couponCode,
		payments,
		changeLegs,
		changeAmount,
		selectedCartIndex,
		currentDraftName,
		currentDraftModified,
		isSavingDraft,
		showDraftDialog,
		isLoadingDrafts,
		currency,
		conversionRate,
		selectedDeliveryCharge,
		applyDiscountOn,
		isPricingCart,
		pricingSource,
		offerEvaluation,
		offerItemDiscountTotal,
		offerGrandTotalDiscountPct,
		itemCount,
		subtotal,
		calculatedTaxes,
		taxAmount,
		includedTaxAmount,
		additionalDiscount,
		totalTaxAmount,
		grandTotal,
		unroundedTotal,
		roundingAdjustment,
		isEmpty,
		customerName,
		totalPayments,
		remainingPayment,
		hasOffers,
		canAddItem,
		revalidateStock,
		pricingIssues,
		pendingRequirements,
		checkoutBlockers,
		resolveLineTracking,
		cartPriceList,
		repriceReview,
		offerConflict,
		applyServerRepricing,
		acknowledgeRepricing,
		customerDiscountPercentage,
		applyCustomerPriceList,
		getStockReservations,
		canAddItemWithDetails,
		addItem,
		addItemWithDetails,
		removeItem,
		setSelectedCartIndex,
		updateItemQty,
		updateItemRate,
		updateItemDiscount,
		updateItemUOM,
		updateItemNotes,
		updateItemDeliveryDate,
		setCustomer,
		setDiscount,
		setItemTax,
		enterReturnMode,
		startReturn,
		exitReturnMode,
		setLoyalty,
		clearLoyalty,
		applyOffer,
		removeOffer,
		applyCoupon,
		removeCoupon,
		syncFreeItems,
		applyPricingRules,
		refreshPricingSnapshot,
		clearAllDiscounts,
		addPayment,
		setPayments,
		clearPayments,
		setChangeLegs,
		setChangeAmount,
		setCurrency,
		clearCart,
		clearAll,
		openPaymentDialog,
		closePaymentDialog,
		getInvoiceData,
		getReceiptSnapshot,
		loadFromInvoice,
		fetchDraftInvoices,
		loadDraftInvoice,
		openDraftDialog,
		closeDraftDialog,
		setDeliveryCharge,
		itemRatePrecision,
	};
});
