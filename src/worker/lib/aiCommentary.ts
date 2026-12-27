import type { BallRow } from "../types";

function extractResponseText(raw: unknown): string {
	if (typeof raw === "string") return raw;
	if (raw && typeof raw === "object" && "response" in raw) {
		const resp = (raw as { response?: unknown }).response;
		if (typeof resp === "string") return resp;
	}
	return "";
}

function sanitizeCommentary(raw: string): string | null {
	const cleaned = raw
		.replace(/^["'`]+|["'`]+$/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (!cleaned || cleaned.length < 12) return null;
	// Require a 2+ char token before punctuation so player initials ("M. Siraj", "G. Maxwell") never truncate the line.
	const firstSentence =
		cleaned.match(/^.{12,175}?[a-z0-9]{2,}[.!?](?=\s|$)/i)?.[0]?.trim() ?? cleaned;
	if (firstSentence.length < 12) return null;
	return firstSentence.length > 180 ? `${firstSentence.slice(0, 177).trimEnd()}...` : firstSentence;
}

/**
 * Generates a lively 1-line commentary string from ONLY the provided ball's fields.
 * Returns null if Workers AI is unavailable, times out, or produces unusable output so
 * callers cleanly retain the deterministic fallback commentary.
 */
export async function generateAiBallCommentary(ball: BallRow, ai?: Ai): Promise<string | null> {
	if (!ai) {
		console.error("[AI] commentary skipped: missing AI binding");
		return null;
	}

	const ballFact = {
		innings: ball.innings,
		delivery: `${ball.over_num}.${ball.ball_in_over}`,
		batter: ball.batter,
		bowler: ball.bowler,
		runs: ball.runs,
		extra_type: ball.extra_type,
		is_wicket: ball.is_wicket === 1,
	};

	try {
		const aiPromise = (ai as { run: (model: string, input: unknown) => Promise<unknown> }).run(
			"@cf/meta/llama-3.1-8b-instruct-fast",
			{
				messages: [
					{
						role: "system",
						content:
							"You are a crisp T20 cricket commentator. Write exactly ONE lively sentence (max 22 words) describing ONLY the ball JSON provided. Do not invent match totals, milestones, player history, or extra facts. No quotes or hashtags.",
					},
					{
						role: "user",
						content: JSON.stringify(ballFact),
					},
				],
				max_tokens: 48,
			},
		);

		const timeoutPromise = new Promise<never>((_, reject) => {
			setTimeout(() => reject(new Error("AI commentary timeout")), 5000);
		});

		const raw = await Promise.race([aiPromise, timeoutPromise]);
		const output = extractResponseText(raw);
		const sanitized = sanitizeCommentary(output);
		if (!sanitized) {
			console.error("[AI] commentary unusable output:", JSON.stringify(raw));
		}
		return sanitized;
	} catch (err) {
		console.error("[AI]", err);
		return null;
	}
}
