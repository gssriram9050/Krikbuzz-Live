export interface ModerationResult {
	flagged: boolean;
	reason: string | null;
	source: "keyword" | "ai" | "clean";
}

// Fast deterministic filter (also acts as fallback when Workers AI is unavailable in local dev).
const ABUSIVE_PATTERNS: Array<{ re: RegExp; reason: string }> = [
	{ re: /\b(kill yourself|kys|go die|hope you die|shoot you|stab you)\b/i, reason: "Threat or self-harm encouragement" },
	{ re: /\b(f+u+c+k+|f[*@#]+k|motherf\w*|shithead|bullshit|b+i+t+c+h+|b1tch|a+s+s+h+o+l+e+|c+u+n+t+|d+i+c+k+h+e+a+d+|b+a+s+t+a+r+d+|sl+u+t+|wh+o+r+e+)\b/i, reason: "Profanity or abusive language" },
	{ re: /\b(idiot|moron|stupid loser|scumbag|trash human|worthless piece)\b/i, reason: "Harassment or personal attack" },
	{ re: /\b(n+i+g+g+\w*|f+a+g+g?\w*|r+e+t+a+r+d\w*)\b/i, reason: "Hate speech or slur" },
];

function checkKeywords(text: string): ModerationResult | null {
	const normalized = text.replace(/\s+/g, " ").trim();
	for (const { re, reason } of ABUSIVE_PATTERNS) {
		if (re.test(normalized)) {
			return { flagged: true, reason, source: "keyword" };
		}
	}
	return null;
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
 * Moderates fan chat using a fast deterministic filter followed by Workers AI
 * (with a short timeout and safe fallback so chat stays fast locally and under outages).
 */
export async function moderateChatMessage(text: string, ai?: Ai): Promise<ModerationResult> {
	const keywordHit = checkKeywords(text);
	if (keywordHit) return keywordHit;

	if (!ai) {
		return { flagged: false, reason: null, source: "clean" };
	}

	try {
		const aiPromise = (ai as { run: (model: string, input: unknown) => Promise<unknown> }).run(
			"@cf/meta/llama-3.1-8b-instruct",
			{
				messages: [
					{
						role: "system",
						content:
							'You are a strict live-sports chat moderator. Reply ONLY with compact JSON: {"abusive":true,"reason":"short reason"} or {"abusive":false,"reason":""}. Flag hate speech, slurs, harassment, threats, explicit sexual content, or severe profanity. Normal cricket banter (e.g. "terrible shot", "what a choke", "bowler got smashed") is allowed.',
					},
					{
						role: "user",
						content: text,
					},
				],
				max_tokens: 48,
			},
		);

		const timeoutPromise = new Promise<never>((_, reject) => {
			setTimeout(() => reject(new Error("AI moderation timeout")), 2500);
		});

		const raw = await Promise.race([aiPromise, timeoutPromise]);
		const output = extractResponseText(raw);
		const jsonMatch = output.match(/\{[\s\S]*?\}/);
		if (jsonMatch) {
			const parsed = JSON.parse(jsonMatch[0]) as { abusive?: unknown; reason?: unknown };
			if (parsed.abusive === true) {
				const reason =
					typeof parsed.reason === "string" && parsed.reason.trim()
						? parsed.reason.trim()
						: "Flagged as abusive or harassing";
				return { flagged: true, reason, source: "ai" };
			}
		}
	} catch {
		// Remote AI may be unavailable in local dev or timed out — rely on keyword filter result.
	}

	return { flagged: false, reason: null, source: "clean" };
}
