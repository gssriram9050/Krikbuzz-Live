import { computeRunRate, formatOvers } from "./simulator";
import type { MatchRow } from "../types";

export interface TopBatterStat {
	batter: string;
	runs: number;
	balls_faced: number;
	fours: number;
	sixes: number;
}

export interface TopBowlerStat {
	bowler: string;
	wickets: number;
	runs_conceded: number;
	legal_balls: number;
	overs: string;
}

export interface MatchAggregates {
	match_id: string;
	title: string;
	team_a: string;
	team_b: string;
	batting_team: string;
	bowling_team: string;
	status: string;
	innings: number;
	runs: number;
	wickets: number;
	legal_balls: number;
	overs: string;
	run_rate: number;
	extras: {
		total: number;
		wides: number;
		no_balls: number;
	};
	boundaries: {
		fours: number;
		sixes: number;
	};
	dots: number;
	total_deliveries: number;
	top_batters: TopBatterStat[];
	top_bowlers: TopBowlerStat[];
	recent_over: {
		over_num: number;
		over_label: number;
		runs: number;
		wickets: number;
		legal_balls: number;
	} | null;
}

export interface AskMatchResult {
	answer: string;
	grounded: boolean;
	stats_used: string[];
}

const REFUSAL_MESSAGE =
	"I can only answer questions from the stored match data for this match (score, overs, run rate, top batters, top bowlers, wickets, boundaries, extras, and recent overs).";

// Topics explicitly outside stored ball-by-ball statistics.
const OUT_OF_SCOPE_RE =
	/\b(weather|temperature|rain|forecast|humidity|wind|stadium capacity|pitch report|ticket|salary|salaries|auction|net worth|contract|paid|income|wife|girlfriend|husband|age|birthday|born|height|biography|umpire|referee|world cup|next match|future|tomorrow|yesterday|last year|history|career|all[- ]time|predict|prediction|who will win|win probability|odds|betting|dream11|fantasy|crypto|bitcoin|stock|recipe|cook|movie|president|prime minister|election|news|politics|joke|poem)\b/i;

// Positive intents backed by SQL aggregates.
const MATCH_DATA_INTENT_RE =
	/\b(scores?|runs?|wickets?|overs?|run\s*rate|crr|rr|top\s*scor(?:er|ing|e)?|highest\s*scor(?:er)?|leading\s*scor(?:er)?|most\s*runs|best\s*bat(?:ter|sman)?|batters?|batsm[ae]n|bowlers?|bowling|most\s*wickets|wicket[- ]?takers?|economy|boundar(?:y|ies)|fours?|4s|sixes?|6s|extras?|wides?|no[- ]?balls?|dots?|recent|last\s*over|this\s*over|current|innings?|teams?|playing|summary|status|who\s+is\s+winning|who\s+leads|total|fall\s+of\s+wickets|stats?)\b/i;

export function isUnanswerableQuestion(question: string): boolean {
	if (OUT_OF_SCOPE_RE.test(question)) {
		return true;
	}
	if (!MATCH_DATA_INTENT_RE.test(question)) {
		return true;
	}
	return false;
}

export async function computeMatchAggregates(
	db: D1Database,
	matchId: string,
): Promise<MatchAggregates | null> {
	const match = await db
		.prepare(
			"SELECT id, title, team_a, team_b, status, innings, legal_balls, runs, wickets, updated_at FROM matches WHERE id = ?1",
		)
		.bind(matchId)
		.first<MatchRow>();

	if (!match) return null;

	// Isolate only the current innings deliveries (handles infinite 'demo' match resets cleanly).
	const boundaryRow = await db
		.prepare(
			"SELECT COALESCE(MAX(seq), 0) AS prev_seq FROM balls WHERE match_id = ?1 AND innings != ?2",
		)
		.bind(matchId, match.innings)
		.first<{ prev_seq: number }>();
	const sinceSeq = boundaryRow?.prev_seq ?? 0;

	const [summaryRow, batterRows, bowlerRows, recentOverRow] = await Promise.all([
		db
			.prepare(
				`SELECT
					COUNT(*) AS total_deliveries,
					COALESCE(SUM(CASE WHEN extra_type = 'WD' THEN runs WHEN extra_type = 'NB' THEN 1 ELSE 0 END), 0) AS total_extras,
					COALESCE(SUM(CASE WHEN extra_type = 'WD' THEN 1 ELSE 0 END), 0) AS wides,
					COALESCE(SUM(CASE WHEN extra_type = 'NB' THEN 1 ELSE 0 END), 0) AS no_balls,
					COALESCE(SUM(CASE WHEN (CASE WHEN extra_type = 'WD' THEN 0 WHEN extra_type = 'NB' THEN MAX(0, runs - 1) ELSE runs END) = 4 THEN 1 ELSE 0 END), 0) AS fours,
					COALESCE(SUM(CASE WHEN (CASE WHEN extra_type = 'WD' THEN 0 WHEN extra_type = 'NB' THEN MAX(0, runs - 1) ELSE runs END) = 6 THEN 1 ELSE 0 END), 0) AS sixes,
					COALESCE(SUM(CASE WHEN is_legal = 1 AND is_wicket = 0 AND runs = 0 THEN 1 ELSE 0 END), 0) AS dots
				 FROM balls
				 WHERE match_id = ?1 AND innings = ?2 AND seq > ?3`,
			)
			.bind(matchId, match.innings, sinceSeq)
			.first<{
				total_deliveries: number;
				total_extras: number;
				wides: number;
				no_balls: number;
				fours: number;
				sixes: number;
				dots: number;
			}>(),

		db
			.prepare(
				`SELECT
					batter,
					COALESCE(SUM(CASE WHEN extra_type = 'WD' THEN 0 WHEN extra_type = 'NB' THEN MAX(0, runs - 1) ELSE runs END), 0) AS runs,
					COALESCE(SUM(CASE WHEN extra_type = 'WD' THEN 0 ELSE 1 END), 0) AS balls_faced,
					COALESCE(SUM(CASE WHEN (CASE WHEN extra_type = 'WD' THEN 0 WHEN extra_type = 'NB' THEN MAX(0, runs - 1) ELSE runs END) = 4 THEN 1 ELSE 0 END), 0) AS fours,
					COALESCE(SUM(CASE WHEN (CASE WHEN extra_type = 'WD' THEN 0 WHEN extra_type = 'NB' THEN MAX(0, runs - 1) ELSE runs END) = 6 THEN 1 ELSE 0 END), 0) AS sixes
				 FROM balls
				 WHERE match_id = ?1 AND innings = ?2 AND seq > ?3
				 GROUP BY batter
				 ORDER BY runs DESC, balls_faced ASC, batter ASC
				 LIMIT 5`,
			)
			.bind(matchId, match.innings, sinceSeq)
			.all<TopBatterStat>(),

		db
			.prepare(
				`SELECT
					bowler,
					COALESCE(SUM(is_wicket), 0) AS wickets,
					COALESCE(SUM(runs), 0) AS runs_conceded,
					COALESCE(SUM(is_legal), 0) AS legal_balls
				 FROM balls
				 WHERE match_id = ?1 AND innings = ?2 AND seq > ?3
				 GROUP BY bowler
				 ORDER BY wickets DESC, runs_conceded ASC, bowler ASC
				 LIMIT 5`,
			)
			.bind(matchId, match.innings, sinceSeq)
			.all<{ bowler: string; wickets: number; runs_conceded: number; legal_balls: number }>(),

		db
			.prepare(
				`SELECT
					over_num,
					COALESCE(SUM(runs), 0) AS runs,
					COALESCE(SUM(is_wicket), 0) AS wickets,
					COALESCE(SUM(is_legal), 0) AS legal_balls
				 FROM balls
				 WHERE match_id = ?1 AND innings = ?2 AND seq > ?3
				   AND over_num = (
				       SELECT MAX(over_num) FROM balls
				       WHERE match_id = ?1 AND innings = ?2 AND seq > ?3
				   )
				 GROUP BY over_num`,
			)
			.bind(matchId, match.innings, sinceSeq)
			.first<{ over_num: number; runs: number; wickets: number; legal_balls: number }>(),
	]);

	const overs = formatOvers(match.legal_balls);
	const runRate = computeRunRate(match.runs, match.legal_balls);
	const battingTeam = match.innings === 1 ? match.team_a : match.team_b;
	const bowlingTeam = match.innings === 1 ? match.team_b : match.team_a;

	return {
		match_id: match.id,
		title: match.title,
		team_a: match.team_a,
		team_b: match.team_b,
		batting_team: battingTeam,
		bowling_team: bowlingTeam,
		status: match.status,
		innings: match.innings,
		runs: match.runs,
		wickets: match.wickets,
		legal_balls: match.legal_balls,
		overs,
		run_rate: runRate,
		extras: {
			total: Number(summaryRow?.total_extras ?? 0),
			wides: Number(summaryRow?.wides ?? 0),
			no_balls: Number(summaryRow?.no_balls ?? 0),
		},
		boundaries: {
			fours: Number(summaryRow?.fours ?? 0),
			sixes: Number(summaryRow?.sixes ?? 0),
		},
		dots: Number(summaryRow?.dots ?? 0),
		total_deliveries: Number(summaryRow?.total_deliveries ?? 0),
		top_batters: (batterRows.results ?? []).map((b) => ({
			batter: b.batter,
			runs: Number(b.runs),
			balls_faced: Number(b.balls_faced),
			fours: Number(b.fours),
			sixes: Number(b.sixes),
		})),
		top_bowlers: (bowlerRows.results ?? []).map((bw) => ({
			bowler: bw.bowler,
			wickets: Number(bw.wickets),
			runs_conceded: Number(bw.runs_conceded),
			legal_balls: Number(bw.legal_balls),
			overs: formatOvers(Number(bw.legal_balls)),
		})),
		recent_over: recentOverRow
			? {
					over_num: Number(recentOverRow.over_num),
					over_label: Number(recentOverRow.over_num) + 1,
					runs: Number(recentOverRow.runs),
					wickets: Number(recentOverRow.wickets),
					legal_balls: Number(recentOverRow.legal_balls),
				}
			: null,
	};
}

function buildDeterministicSqlAnswer(question: string, stats: MatchAggregates): { answer: string; statsUsed: string[] } {
	const q = question.toLowerCase();

	if (stats.total_deliveries === 0) {
		return {
			answer: `No deliveries have been recorded yet in innings ${stats.innings} of ${stats.title} (${stats.team_a} vs ${stats.team_b}).`,
			statsUsed: ["match_summary"],
		};
	}

	if (/\b(top\s*scor|highest|leading\s*scor|most\s*runs|best\s*bat|batter|batsm)/.test(q)) {
		const top = stats.top_batters[0];
		if (!top) {
			return { answer: "No batting statistics are available yet.", statsUsed: ["top_batters"] };
		}
		const runnerUp = stats.top_batters[1];
		const fourLabel = top.fours === 1 ? "four" : "fours";
		const sixLabel = top.sixes === 1 ? "six" : "sixes";
		const base = `${top.batter} is the top scorer in innings ${stats.innings} with ${top.runs} runs off ${top.balls_faced} balls (${top.fours} ${fourLabel}, ${top.sixes} ${sixLabel}).`;
		const extra = runnerUp ? ` Next is ${runnerUp.batter} with ${runnerUp.runs} runs.` : "";
		return { answer: base + extra, statsUsed: ["top_batters", "match_summary"] };
	}

	if (/\b(most\s*wickets|wicket[- ]?taker|top\s*bowler|best\s*bowler|bowler|bowling|economy)/.test(q)) {
		const top = stats.top_bowlers[0];
		if (!top) {
			return { answer: "No bowling statistics are available yet.", statsUsed: ["top_bowlers"] };
		}
		return {
			answer: `${top.bowler} leads the bowling with ${top.wickets} ${top.wickets === 1 ? "wicket" : "wickets"} for ${top.runs_conceded} runs in ${top.overs} overs.`,
			statsUsed: ["top_bowlers", "match_summary"],
		};
	}

	if (/\b(run\s*rate|crr|rr)\b/.test(q)) {
		return {
			answer: `The current run rate is ${stats.run_rate.toFixed(2)} runs per over (${stats.batting_team} are ${stats.runs}/${stats.wickets} in ${stats.overs} overs).`,
			statsUsed: ["match_summary"],
		};
	}

	if (/\b(extra|wide|no[- ]?ball)/.test(q)) {
		return {
			answer: `There have been ${stats.extras.total} extra runs in innings ${stats.innings} (${stats.extras.wides} ${stats.extras.wides === 1 ? "wide" : "wides"}, ${stats.extras.no_balls} ${stats.extras.no_balls === 1 ? "no-ball" : "no-balls"}).`,
			statsUsed: ["extras"],
		};
	}

	if (/\b(boundar|four|4s|six|6s)/.test(q)) {
		const total = stats.boundaries.fours + stats.boundaries.sixes;
		return {
			answer: `${stats.batting_team} have hit ${total} boundaries in innings ${stats.innings}: ${stats.boundaries.fours} fours and ${stats.boundaries.sixes} sixes.`,
			statsUsed: ["boundaries"],
		};
	}

	if (/\b(dot)/.test(q)) {
		return {
			answer: `There have been ${stats.dots} dot balls across ${stats.overs} overs in innings ${stats.innings}.`,
			statsUsed: ["dots", "match_summary"],
		};
	}

	if (/\b(recent\s*over|last\s*over|this\s*over|current\s*over)/.test(q) && stats.recent_over) {
		const r = stats.recent_over;
		return {
			answer: `Over ${r.over_label} has produced ${r.runs} ${r.runs === 1 ? "run" : "runs"} and ${r.wickets} ${r.wickets === 1 ? "wicket" : "wickets"} across ${r.legal_balls} ${r.legal_balls === 1 ? "legal ball" : "legal balls"} so far.`,
			statsUsed: ["recent_over"],
		};
	}

	if (/\b(wickets?|fall\s+of\s+wickets)\b/.test(q)) {
		const top = stats.top_bowlers[0];
		const extra = top && top.wickets > 0 ? ` ${top.bowler} leads with ${top.wickets}.` : "";
		return {
			answer: `${stats.batting_team} have lost ${stats.wickets} ${stats.wickets === 1 ? "wicket" : "wickets"} for ${stats.runs} runs in ${stats.overs} overs.${extra}`,
			statsUsed: ["match_summary", "top_bowlers"],
		};
	}

	const topBat = stats.top_batters[0];
	const batSnippet = topBat ? ` Top scorer: ${topBat.batter} (${topBat.runs} off ${topBat.balls_faced}).` : "";
	return {
		answer: `${stats.batting_team} are ${stats.runs}/${stats.wickets} in ${stats.overs} overs (CRR ${stats.run_rate.toFixed(2)}) vs ${stats.bowling_team} in innings ${stats.innings}.${batSnippet}`,
		statsUsed: ["match_summary", "top_batters"],
	};
}

function extractResponseText(raw: unknown): string {
	if (typeof raw === "string") return raw;
	if (raw && typeof raw === "object" && "response" in raw) {
		const resp = (raw as { response?: unknown }).response;
		if (typeof resp === "string") return resp;
	}
	return "";
}

/**
 * Answers a fan's question strictly from SQL-computed match aggregates.
 * Refuses out-of-scope questions without calling the LLM and never sends raw ball rows.
 */
export async function answerMatchQuestion(
	db: D1Database,
	matchId: string,
	question: string,
	ai?: Ai,
): Promise<AskMatchResult | null> {
	const stats = await computeMatchAggregates(db, matchId);
	if (!stats) return null;

	if (isUnanswerableQuestion(question)) {
		return {
			answer: REFUSAL_MESSAGE,
			grounded: false,
			stats_used: [],
		};
	}

	const fallback = buildDeterministicSqlAnswer(question, stats);

	if (ai) {
		try {
			const aiPromise = (ai as { run: (model: string, input: unknown) => Promise<unknown> }).run(
				"@cf/meta/llama-3.1-8b-instruct-fast",
				{
					messages: [
						{
							role: "system",
							content: `You are Krikbuzz Live's match stats assistant. Answer the user's question in 1-2 short sentences using ONLY the exact numbers inside the provided SQL_AGGREGATES JSON. Never do arithmetic beyond reading values in the JSON, never invent facts or numbers. If the question cannot be answered strictly from SQL_AGGREGATES, reply with: "${REFUSAL_MESSAGE}"`,
						},
						{
							role: "user",
							content: `SQL_AGGREGATES=${JSON.stringify(stats)}\nQUESTION=${question}`,
						},
					],
					max_tokens: 96,
				},
			);

			const timeoutPromise = new Promise<never>((_, reject) => {
				setTimeout(() => reject(new Error("AI ask timeout")), 5000);
			});

			const raw = await Promise.race([aiPromise, timeoutPromise]);
			const text = extractResponseText(raw).trim();
			if (text.length >= 10) {
				const grounded = !text.startsWith("I can only answer questions from the stored match data");
				return {
					answer: text,
					grounded,
					stats_used: grounded ? fallback.statsUsed : [],
				};
			}
		} catch (err) {
			console.error("[AI]", err);
		}
	}

	return {
		answer: fallback.answer,
		grounded: true,
		stats_used: fallback.statsUsed,
	};
}
