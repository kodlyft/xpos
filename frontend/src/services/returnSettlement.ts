import type { ReturnSettlement, SpentPoints } from "@/types/pos.types";

export interface ReturnRefund {
	refund: number;
	loyalty: number;
	owed: number;
	kept: number;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function spentPointsKept(points: SpentPoints | null | undefined, returnTotal: number): number {
	if (!points) return 0;
	const earnedAfter = (returned: number) =>
		Math.max(Math.trunc((points.eligible - returned) / (points.factor || 1)), 0);
	const short = (returned: number) => Math.max(points.used - earnedAfter(returned), 0);
	const lost = short(points.returned + returnTotal) - short(points.returned);
	return round2(Math.max(lost, 0) * points.value);
}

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
	const kept = round2(Math.min(spentPointsKept(settlement.spent_points, total), afterPoints - owed));
	return { refund: round2(afterPoints - owed - kept), loyalty, owed, kept };
}
