import { type FormEvent, useState } from "react";

interface AskPanelProps {
	matchId: string;
}

interface AskEntry {
	id: string;
	question: string;
	answer: string;
	grounded: boolean;
	statsUsed: string[];
}

const QUICK_PROMPTS = [
	"Who is the top scorer?",
	"Current run rate?",
	"Who has the most wickets?",
	"How many extras?",
	"Recent over summary?",
];

export function AskPanel({ matchId }: AskPanelProps) {
	const [question, setQuestion] = useState("");
	const [asking, setAsking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [history, setHistory] = useState<AskEntry[]>([]);

	const submitQuestion = async (rawQuestion: string) => {
		const trimmed = rawQuestion.trim();
		if (!trimmed || asking) return;

		setAsking(true);
		setError(null);
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ question: trimmed }),
			});
			const data = (await res.json()) as {
				answer?: string;
				grounded?: boolean;
				stats_used?: string[];
				error?: string;
			};
			if (!res.ok || !data.answer) {
				setError(data.error ?? `Failed to answer (${res.status})`);
				return;
			}
			setHistory((prev) => [
				{
					id: crypto.randomUUID(),
					question: trimmed,
					answer: data.answer!,
					grounded: data.grounded !== false,
					statsUsed: Array.isArray(data.stats_used) ? data.stats_used : [],
				},
				...prev.slice(0, 5),
			]);
			setQuestion("");
		} catch {
			setError("Network error while querying match stats.");
		} finally {
			setAsking(false);
		}
	};

	const handleSubmit = (e: FormEvent) => {
		e.preventDefault();
		void submitQuestion(question);
	};

	return (
		<section
			aria-label="Ask the match AI assistant"
			className="rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-xl"
		>
			<div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
				<div>
					<h2 className="text-sm font-semibold tracking-tight text-white">Ask the Match</h2>
					<p className="text-[11px] text-slate-400">SQL-verified stats • zero guesswork</p>
				</div>
				<span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-violet-300 ring-1 ring-inset ring-violet-400/30">
					AI
				</span>
			</div>

			<div className="space-y-3 p-4">
				<div className="flex flex-wrap gap-1.5" aria-label="Suggested match questions">
					{QUICK_PROMPTS.map((prompt) => (
						<button
							key={prompt}
							type="button"
							disabled={asking}
							onClick={() => void submitQuestion(prompt)}
							className="rounded-full border border-slate-700/90 bg-slate-950/70 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-violet-400/60 hover:text-white focus:outline-none focus:ring-2 focus:ring-violet-400 disabled:opacity-50"
						>
							{prompt}
						</button>
					))}
				</div>

				<form onSubmit={handleSubmit} className="flex items-center gap-2">
					<label htmlFor="ask-match-input" className="sr-only">
						Ask a question about this match
					</label>
					<input
						id="ask-match-input"
						type="text"
						maxLength={300}
						value={question}
						onChange={(e) => setQuestion(e.target.value)}
						placeholder="Ask about score, batters, bowlers..."
						disabled={asking}
						className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30 disabled:opacity-60"
					/>
					<button
						type="submit"
						disabled={asking || !question.trim()}
						className="shrink-0 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400 disabled:opacity-50"
					>
						{asking ? "..." : "Ask"}
					</button>
				</form>

				{error && (
					<p
						role="alert"
						className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
					>
						{error}
					</p>
				)}

				<div aria-live="polite" className="space-y-2">
					{asking && (
						<div className="animate-pulse rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
							<div className="h-3 w-2/3 rounded bg-slate-800" />
							<div className="mt-2 h-3 w-5/6 rounded bg-slate-800" />
						</div>
					)}

					{history.length === 0 && !asking ? (
						<p className="rounded-xl border border-dashed border-slate-800 px-3 py-4 text-center text-[11px] text-slate-500">
							Tap a chip above or ask anything about the live match stats.
						</p>
					) : (
						history.map((item) => (
							<article
								key={item.id}
								className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
							>
								<div className="flex items-start justify-between gap-2">
									<p className="font-semibold text-slate-200">{item.question}</p>
									<span
										className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
											item.grounded
												? "bg-emerald-500/15 text-emerald-300"
												: "bg-amber-500/15 text-amber-300"
										}`}
									>
										{item.grounded ? "SQL" : "Refused"}
									</span>
								</div>
								<p className="mt-1.5 leading-relaxed text-slate-300">{item.answer}</p>
							</article>
						))
					)}
				</div>
			</div>
		</section>
	);
}
