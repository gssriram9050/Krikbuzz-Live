import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUnanswerableQuestion } from "../src/worker/lib/askMatch";
import { hashPassword, signJwt, verifyJwt, verifyPassword } from "../src/worker/lib/crypto";
import { moderateChatMessage } from "../src/worker/lib/moderation";
import {
	bucketForRuns,
	isOverLocked,
	isValidBucket,
	scoreCompletedOver,
	scorePrediction,
} from "../src/worker/lib/predictions";
import { computeRunRate, formatOvers, generateNextDelivery } from "../src/worker/lib/simulator";

describe("simulator cricket math", () => {
	it("formats legal balls into cricket overs", () => {
		assert.equal(formatOvers(0), "0.0");
		assert.equal(formatOvers(1), "0.1");
		assert.equal(formatOvers(5), "0.5");
		assert.equal(formatOvers(6), "1.0");
		assert.equal(formatOvers(119), "19.5");
		assert.equal(formatOvers(120), "20.0");
		assert.equal(formatOvers(-3), "0.0");
	});

	it("computes exact run rate to 2 decimal places", () => {
		assert.equal(computeRunRate(0, 0), 0);
		assert.equal(computeRunRate(10, 0), 0);
		assert.equal(computeRunRate(12, 6), 12);
		assert.equal(computeRunRate(10, 12), 5);
		assert.equal(computeRunRate(82, 58), 8.48);
	});

	it("rolls over from innings 1 to innings 2 and resets after innings 2 while keeping seq monotonic", () => {
		const endInn1 = generateNextDelivery(
			{
				id: "demo",
				title: "Krikbuzz Demo T20",
				team_a: "Mumbai Mavericks",
				team_b: "Bengaluru Blazers",
				status: "live",
				innings: 1,
				legal_balls: 120,
				runs: 165,
				wickets: 6,
				updated_at: new Date().toISOString(),
			},
			130,
		);
		assert.equal(endInn1.ball.innings, 2);
		assert.equal(endInn1.ball.seq, 130);
		assert.equal(endInn1.ball.over_num, 0);
		assert.equal(endInn1.ball.ball_in_over, 1);

		const endInn2 = generateNextDelivery(
			{
				id: "demo",
				title: "Krikbuzz Demo T20",
				team_a: "Mumbai Mavericks",
				team_b: "Bengaluru Blazers",
				status: "live",
				innings: 2,
				legal_balls: 85,
				runs: 140,
				wickets: 10,
				updated_at: new Date().toISOString(),
			},
			220,
		);
		assert.equal(endInn2.ball.innings, 1);
		assert.equal(endInn2.ball.seq, 220);
		assert.equal(endInn2.ball.over_num, 0);
	});
});

describe("predictions rules", () => {
	it("validates prediction buckets", () => {
		assert.equal(isValidBucket("0-5"), true);
		assert.equal(isValidBucket("6-10"), true);
		assert.equal(isValidBucket("11+"), true);
		assert.equal(isValidBucket("0-6"), false);
		assert.equal(isValidBucket(""), false);
		assert.equal(isValidBucket(6), false);
	});

	it("classifies run totals into exact buckets", () => {
		assert.equal(bucketForRuns(0), "0-5");
		assert.equal(bucketForRuns(5), "0-5");
		assert.equal(bucketForRuns(6), "6-10");
		assert.equal(bucketForRuns(10), "6-10");
		assert.equal(bucketForRuns(11), "11+");
		assert.equal(bucketForRuns(24), "11+");
	});

	it("scores 10 exact, 3 adjacent, and 0 otherwise", () => {
		assert.equal(scorePrediction("0-5", "0-5"), 10);
		assert.equal(scorePrediction("6-10", "6-10"), 10);
		assert.equal(scorePrediction("11+", "11+"), 10);

		assert.equal(scorePrediction("0-5", "6-10"), 3);
		assert.equal(scorePrediction("6-10", "0-5"), 3);
		assert.equal(scorePrediction("6-10", "11+"), 3);
		assert.equal(scorePrediction("11+", "6-10"), 3);

		assert.equal(scorePrediction("0-5", "11+"), 0);
		assert.equal(scorePrediction("11+", "0-5"), 0);
	});

	it("locks overs precisely when their first legal ball is bowled", () => {
		assert.equal(isOverLocked(1, 0, 1, 0), false);
		assert.equal(isOverLocked(1, 1, 1, 0), true);
		assert.equal(isOverLocked(1, 5, 1, 1), false);
		assert.equal(isOverLocked(1, 6, 1, 0), true);
		assert.equal(isOverLocked(1, 6, 1, 1), false);
		assert.equal(isOverLocked(1, 7, 1, 1), true);
		assert.equal(isOverLocked(2, 0, 1, 19), true);
		assert.equal(isOverLocked(1, 100, 2, 0), false);
	});

	it("skips balls and leaderboard queries in scoreCompletedOver when no pending predictions exist", async () => {
		const queries: string[] = [];
		const mockDb = {
			prepare(sql: string) {
				queries.push(sql.trim());
				return {
					bind() {
						return {
							async all() {
								return { results: [] };
							},
						};
					},
				};
			},
		} as unknown as D1Database;

		const res = await scoreCompletedOver(mockDb, "demo", 1, 0, 6);
		assert.equal(res, null);
		assert.equal(queries.length, 1);
		assert.match(queries[0], /FROM predictions/i);
	});
});

describe("chat moderation deterministic fallback", () => {
	it("flags abusive, threatening, and slur-laden messages", async () => {
		const res1 = await moderateChatMessage("you are a fucking idiot go die");
		assert.equal(res1.flagged, true);
		assert.equal(res1.source, "keyword");

		const res2 = await moderateChatMessage("go kys right now");
		assert.equal(res2.flagged, true);
	});

	it("allows normal cricket banter", async () => {
		const res = await moderateChatMessage("What a massive six by Kohli! Bowler got smashed!");
		assert.equal(res.flagged, false);
		assert.equal(res.source, "clean");
	});
});

describe("askMatch intent & refusal detection", () => {
	it("allows match-stat questions", () => {
		assert.equal(isUnanswerableQuestion("Who is the top scorer?"), false);
		assert.equal(isUnanswerableQuestion("What is the current run rate?"), false);
		assert.equal(isUnanswerableQuestion("How many boundaries so far?"), false);
		assert.equal(isUnanswerableQuestion("Who has the most wickets?"), false);
		assert.equal(isUnanswerableQuestion("How many extras?"), false);
		assert.equal(isUnanswerableQuestion("Recent over summary?"), false);
	});

	it("refuses out-of-scope and unanswerable questions", () => {
		assert.equal(isUnanswerableQuestion("What is the weather in Mumbai right now?"), true);
		assert.equal(isUnanswerableQuestion("Who will win the next World Cup?"), true);
		assert.equal(isUnanswerableQuestion("What is Virat Kohli's IPL salary?"), true);
		assert.equal(isUnanswerableQuestion("Tell me a funny joke"), true);
	});
});

describe("Web Crypto auth helpers", () => {
	it("hashes and verifies passwords with PBKDF2-SHA256", async () => {
		const hash = await hashPassword("CricketPass123!");
		assert.match(hash, /^pbkdf2_sha256\$100000\$[0-9a-f]+\$[0-9a-f]+$/);
		assert.equal(await verifyPassword("CricketPass123!", hash), true);
		assert.equal(await verifyPassword("WrongPassword!", hash), false);
	});

	it("signs, verifies, and rejects tampered or expired HS256 JWTs", async () => {
		const secret = "unit-test-secret-32-bytes-minimum!!";
		const token = await signJwt(
			{ sub: "u1", email: "fan@krikbuzz.live", name: "Test Fan", role: "fan" },
			secret,
			60,
		);
		const claims = await verifyJwt(token, secret);
		assert.ok(claims);
		assert.equal(claims.sub, "u1");
		assert.equal(claims.role, "fan");

		assert.equal(await verifyJwt(token, "wrong-secret"), null);
		assert.equal(await verifyJwt(`${token}x`, secret), null);

		const expired = await signJwt(
			{ sub: "u1", email: "fan@krikbuzz.live", name: "Test Fan", role: "fan" },
			secret,
			-10,
		);
		assert.equal(await verifyJwt(expired, secret), null);
	});
});
