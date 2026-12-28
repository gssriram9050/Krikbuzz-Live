import type { LeaderboardEntry, PredictionBucket, PredictionRow, ScoredOverSummary } from "../types";

export const VALID_BUCKETS: readonly PredictionBucket[] = ["0-5", "6-10", "11+"];

export function isValidBucket(value: unknown): value is PredictionBucket {
	return typeof value === "string" && (VALID_BUCKETS as readonly string[]).includes(value);
}

export function bucketForRuns(totalRuns: number): PredictionBucket {
	if (totalRuns <= 5) return "0-5";
	if (totalRuns <= 10) return "6-10";
	return "11+";
}

export function scorePrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
	if (predicted === actual) return 10;
	const pIdx = VALID_BUCKETS.indexOf(predicted);
	const aIdx = VALID_BUCKETS.indexOf(actual);
	if (pIdx !== -1 && aIdx !== -1 && Math.abs(pIdx - aIdx) === 1) {
		return 3;
	}
	return 0;
}

/**
 * Computes whether a prediction for (innings, over) is still open.
 * An over is locked as soon as its first legal ball has been bowled (or the innings moved past it).
 */
export function isOverLocked(
	matchInnings: number,
	matchLegalBalls: number,
	targetInnings: number,
	targetOver: number,
): boolean {
	if (targetInnings < matchInnings) return true;
	if (targetInnings > matchInnings) return false;
	return matchLegalBalls > targetOver * 6;
}

export async function getMatchLeaderboard(db: D1Database, matchId: string): Promise<LeaderboardEntry[]> {
	const { results } = await db
		.prepare(
			`SELECT
				p.user_id,
				u.name,
				COALESCE(SUM(COALESCE(p.points, 0)), 0) AS points,
				COUNT(p.id) AS predictions_count,
				COALESCE(SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END), 0) AS exact_hits
			 FROM predictions p
			 INNER JOIN users u ON u.id = p.user_id
			 WHERE p.match_id = ?1
			 GROUP BY p.user_id, u.name
			 ORDER BY points DESC, exact_hits DESC, predictions_count DESC, u.name ASC
			 LIMIT 50`,
		)
		.bind(matchId)
		.all<{
			user_id: string;
			name: string;
			points: number;
			predictions_count: number;
			exact_hits: number;
		}>();

	return (results ?? []).map((row, idx) => ({
		rank: idx + 1,
		user_id: row.user_id,
		name: row.name,
		points: Number(row.points ?? 0),
		predictions_count: Number(row.predictions_count ?? 0),
		exact_hits: Number(row.exact_hits ?? 0),
	}));
}

/**
 * Scores all pending predictions for a completed over (called after the 6th legal ball).
 * Walks backward from the completing ball's seq until 6 legal deliveries are counted,
 * so totals stay accurate even after the demo match loops across innings.
 */
export async function scoreCompletedOver(
	db: D1Database,
	matchId: string,
	innings: number,
	overNum: number,
	upToSeq: number,
): Promise<{ summary: ScoredOverSummary; leaderboard: LeaderboardEntry[] } | null> {
	// Fast-path: skip balls + leaderboard queries when no pending predictions exist for this over.
	const { results: pending } = await db
		.prepare(
			`SELECT id, match_id, user_id, innings, over_num, bucket, points, created_at
			 FROM predictions
			 WHERE match_id = ?1 AND innings = ?2 AND over_num = ?3 AND points IS NULL`,
		)
		.bind(matchId, innings, overNum)
		.all<PredictionRow>();

	const rowsToScore = pending ?? [];
	if (rowsToScore.length === 0) {
		return null;
	}

	const { results: recentBalls } = await db
		.prepare(
			`SELECT seq, runs, is_legal
			 FROM balls
			 WHERE match_id = ?1 AND innings = ?2 AND over_num = ?3 AND seq <= ?4
			 ORDER BY seq DESC
			 LIMIT 30`,
		)
		.bind(matchId, innings, overNum, upToSeq)
		.all<{ seq: number; runs: number; is_legal: number }>();

	if (!recentBalls || recentBalls.length === 0) return null;

	let legalCount = 0;
	let totalRuns = 0;
	for (const b of recentBalls) {
		totalRuns += b.runs;
		if (b.is_legal) {
			legalCount += 1;
			if (legalCount === 6) break;
		}
	}

	if (legalCount < 6) {
		return null;
	}

	const actualBucket = bucketForRuns(totalRuns);

	const statements = rowsToScore.map((row) =>
		db
			.prepare("UPDATE predictions SET points = ?1 WHERE id = ?2 AND points IS NULL")
			.bind(scorePrediction(row.bucket, actualBucket), row.id),
	);
	await db.batch(statements);

	const leaderboard = await getMatchLeaderboard(db, matchId);
	return {
		summary: {
			innings,
			over: overNum,
			runs: totalRuns,
			bucket: actualBucket,
			updated_count: rowsToScore.length,
		},
		leaderboard,
	};
}
