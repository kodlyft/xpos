import type { ReturnSettlement } from "@/types/pos.types";

export interface ReturnRefund {
	refund: number;
	loyalty: number;
	owed: number;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function settleReturn(settlement: ReturnSettlement, returnTotal: number): ReturnRefund {
	const total = round2(Math.abs(returnTotal));
	const grandTotal = settlement.grand_total || 0;
	const loyaltyTotal = settlement.loyalty_amount || 0;
	const loyaltyBackBy = (returned: number) =>
		!grandTotal || !loyaltyTotal
			? 0
			: returned >= grandTotal - 0.005
				? loyaltyTotal
				: round2(Math.min(loyaltyTotal, (returned * loyaltyTotal) / grandTotal));
	const before = settlement.returned_amount || 0;
	const loyalty = round2(Math.max(0, loyaltyBackBy(before + total) - loyaltyBackBy(before)));
	const afterPoints = round2(total - loyalty);
	const owed = round2(Math.min(afterPoints, Math.max(0, settlement.outstanding || 0)));
	return { refund: round2(afterPoints - owed), loyalty, owed };
}
