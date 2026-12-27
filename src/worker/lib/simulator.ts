import type { BallRow, MatchDto, MatchRow } from "../types";

export const DEMO_MATCH_ID = "demo";
export const MAX_LEGAL_BALLS_PER_INNINGS = 120; // 20 overs
export const MAX_WICKETS_PER_INNINGS = 10;

const TEAM_A_BATTERS = [
	"R. Sharma",
	"I. Kishan",
	"S. Yadav",
	"T. Varma",
	"H. Pandya",
	"N. Wadhera",
	"T. David",
	"P. Chawla",
	"J. Bumrah",
	"G. Coetzee",
	"A. Madhwal",
];

const TEAM_A_BOWLERS = [
	"J. Bumrah",
	"G. Coetzee",
	"A. Madhwal",
	"H. Pandya",
	"P. Chawla",
	"S. Gopal",
];

const TEAM_B_BATTERS = [
	"V. Kohli",
	"F. du Plessis",
	"R. Patidar",
	"G. Maxwell",
	"C. Green",
	"D. Karthik",
	"M. Lomror",
	"K. Sharma",
	"M. Siraj",
	"Y. Dayal",
	"L. Ferguson",
];

const TEAM_B_BOWLERS = [
	"M. Siraj",
	"Y. Dayal",
	"L. Ferguson",
	"C. Green",
	"G. Maxwell",
	"K. Sharma",
];

export function formatOvers(legalBalls: number): string {
	const safe = Math.max(0, Math.floor(legalBalls));
	return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
	if (legalBalls <= 0) return 0;
	return Math.round((runs / (legalBalls / 6)) * 100) / 100;
}

export function toMatchDto(row: MatchRow): MatchDto {
	return {
		...row,
		overs: formatOvers(row.legal_balls),
		run_rate: computeRunRate(row.runs, row.legal_balls),
	};
}

interface DeliveryOutcome {
	runs: number;
	extra_type: "WD" | "NB" | null;
	is_legal: 0 | 1;
	is_wicket: 0 | 1;
}

function rollDeliveryOutcome(): DeliveryOutcome {
	const r = Math.random();
	// Extras (~7%): wides and no-balls (not legal deliveries)
	if (r < 0.045) {
		return { runs: 1, extra_type: "WD", is_legal: 0, is_wicket: 0 };
	}
	if (r < 0.07) {
		const extraRuns = Math.random();
		const batRuns = extraRuns < 0.6 ? 0 : extraRuns < 0.85 ? 1 : extraRuns < 0.96 ? 4 : 6;
		return { runs: 1 + batRuns, extra_type: "NB", is_legal: 0, is_wicket: 0 };
	}

	// Legal deliveries (~93%)
	const l = Math.random();
	if (l < 0.06) return { runs: 0, extra_type: null, is_legal: 1, is_wicket: 1 };
	if (l < 0.36) return { runs: 0, extra_type: null, is_legal: 1, is_wicket: 0 };
	if (l < 0.69) return { runs: 1, extra_type: null, is_legal: 1, is_wicket: 0 };
	if (l < 0.80) return { runs: 2, extra_type: null, is_legal: 1, is_wicket: 0 };
	if (l < 0.815) return { runs: 3, extra_type: null, is_legal: 1, is_wicket: 0 };
	if (l < 0.93) return { runs: 4, extra_type: null, is_legal: 1, is_wicket: 0 };
	return { runs: 6, extra_type: null, is_legal: 1, is_wicket: 0 };
}

function pick<T>(items: T[], seedIndex: number): T {
	return items[Math.abs(seedIndex) % items.length];
}

export function buildFallbackCommentary(
	batter: string,
	bowler: string,
	outcome: DeliveryOutcome,
	inningsLabelPrefix: string,
): string {
	let line: string;
	if (outcome.is_wicket) {
		const templates = [
			`OUT! ${bowler} strikes! ${batter} holes out to deep mid-wicket.`,
			`WICKET! ${batter} edges ${bowler} straight through to the keeper!`,
			`BOWLED! ${bowler} rattles the stumps — ${batter} has to walk back!`,
			`GONE! Sharp catch in the ring as ${bowler} outsmarts ${batter}.`,
		];
		line = pick(templates, Math.floor(Math.random() * templates.length));
	} else if (outcome.extra_type === "WD") {
		line = `Wide ball from ${bowler}, drifting too far outside off (+1 extra).`;
	} else if (outcome.extra_type === "NB") {
		const bat = outcome.runs - 1;
		line =
			bat > 0
				? `No-ball from ${bowler}! ${batter} cashes in for ${bat} off the bat (+${outcome.runs} total). Free hit coming up!`
				: `No-ball! ${bowler} oversteps — extra run awarded and a free hit is next.`;
	} else if (outcome.runs === 6) {
		const templates = [
			`SIX! ${batter} sends ${bowler} soaring way back over long-on!`,
			`MAXIMUM! Clean swing from ${batter}, launched over deep square leg off ${bowler}!`,
			`HUGE SIX! ${batter} picks the length early and dispatches ${bowler} into the stands!`,
		];
		line = pick(templates, Math.floor(Math.random() * templates.length));
	} else if (outcome.runs === 4) {
		const templates = [
			`FOUR! ${batter} creams ${bowler} through extra cover for a crisp boundary.`,
			`FOUR! Pulled with authority by ${batter}, beating deep square off ${bowler}.`,
			`FOUR! Elegant flick off the pads from ${batter} races away to the fence.`,
		];
		line = pick(templates, Math.floor(Math.random() * templates.length));
	} else if (outcome.runs === 3) {
		line = `Great running! ${batter} punches ${bowler} into the deep gap and they sprint back for three.`;
	} else if (outcome.runs === 2) {
		line = `${batter} works ${bowler} behind square and hustles well for a couple.`;
	} else if (outcome.runs === 1) {
		line = `${batter} rotates the strike with a neat single off ${bowler}.`;
	} else {
		const templates = [
			`Dot ball. Good length from ${bowler}, defended solidly by ${batter}.`,
			`No run. ${bowler} beats the outside edge of ${batter}'s bat!`,
			`Tight line from ${bowler}; ${batter} taps it back down the pitch.`,
		];
		line = pick(templates, Math.floor(Math.random() * templates.length));
	}
	return inningsLabelPrefix ? `${inningsLabelPrefix} ${line}` : line;
}

export interface GeneratedDelivery {
	ball: BallRow;
	updatedMatch: MatchDto;
}

/**
 * Generates the next realistic T20 delivery for a match.
 * Rolls over from innings 1 -> innings 2 and resets back to innings 1 after
 * innings 2 completes so match id 'demo' loops indefinitely while keeping seq monotonic.
 */
export function generateNextDelivery(match: MatchRow, nextSeq: number): GeneratedDelivery {
	let innings = match.innings;
	let legalBalls = match.legal_balls;
	let runs = match.runs;
	let wickets = match.wickets;
	let prefix = "";

	// Roll over BEFORE emitting the next delivery so fans can briefly see the completed innings score.
	if (legalBalls >= MAX_LEGAL_BALLS_PER_INNINGS || wickets >= MAX_WICKETS_PER_INNINGS) {
		if (innings === 1) {
			innings = 2;
			prefix = `[2nd Innings begins — ${match.team_b} chasing ${runs + 1}]`;
		} else {
			innings = 1;
			prefix = `[New Demo Match — ${match.team_a} batting first]`;
		}
		legalBalls = 0;
		runs = 0;
		wickets = 0;
	}

	const battingRoster = innings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
	const bowlingRoster = innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;

	const overNum = Math.floor(legalBalls / 6);
	const ballInOver = (legalBalls % 6) + 1;

	// Keep (legalBalls + wickets) parity invariant across wickets so a dismissed batter never immediately reappears.
	const strikerSlot = wickets + ((legalBalls + wickets) % 2);
	const batter = pick(battingRoster, Math.min(strikerSlot, battingRoster.length - 1));
	const bowler = pick(bowlingRoster, overNum);

	const outcome = rollDeliveryOutcome();
	const newLegalBalls = legalBalls + outcome.is_legal;
	const newRuns = runs + outcome.runs;
	const newWickets = wickets + outcome.is_wicket;
	const now = new Date().toISOString();

	const commentary = buildFallbackCommentary(batter, bowler, outcome, prefix);

	const ball: BallRow = {
		id: crypto.randomUUID(),
		match_id: match.id,
		seq: nextSeq,
		innings,
		over_num: overNum,
		ball_in_over: ballInOver,
		batter,
		bowler,
		runs: outcome.runs,
		extra_type: outcome.extra_type,
		is_legal: outcome.is_legal,
		is_wicket: outcome.is_wicket,
		commentary,
		created_at: now,
	};

	const updatedRow: MatchRow = {
		...match,
		status: "live",
		innings,
		legal_balls: newLegalBalls,
		runs: newRuns,
		wickets: newWickets,
		updated_at: now,
	};

	return {
		ball,
		updatedMatch: toMatchDto(updatedRow),
	};
}
