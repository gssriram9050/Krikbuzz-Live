import { type FormEvent, useState } from "react";
import { SparkleIcon, SqlIcon } from "./Icons";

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
			className="rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-sm dark:shadow-lg"
		>
			<div className="flex items-center justify-between gap-2 border-b border-[var(--kb-border-subtle)] px-4 py-3">
				<div>
					<h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
						Ask the Match
					</h2>
					<p className="text-[11px] text-slate-500 dark:text-slate-400">
						SQL-verified stats • zero guesswork
					</p>
				</div>
				<span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-500/25 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30">
					<SparkleIcon className="h-3 w-3" />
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
							className="rounded-full border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-1.5 text-[11px] font-medium text-slate-700 transition-all duration-150 hover:border-violet-400 hover:bg-violet-500/10 hover:text-violet-900 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:opacity-50 dark:text-slate-300 dark:hover:border-violet-400/60 dark:hover:text-white dark:focus:ring-violet-400"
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
						className="min-w-0 flex-1 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:bg-[var(--kb-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/25 disabled:opacity-60 dark:text-white dark:placeholder-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-400/30"
					/>
					<button
						type="submit"
						disabled={asking || !question.trim()}
						className="shrink-0 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:bg-violet-300 disabled:text-white dark:bg-violet-500 dark:hover:bg-violet-400 dark:focus:ring-violet-400 dark:disabled:bg-violet-500/40 dark:disabled:text-slate-200/80"
					>
						{asking ? "..." : "Ask"}
					</button>
				</form>

				{error && (
					<p
						role="alert"
						className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200"
					>
						{error}
					</p>
				)}

				<div aria-live="polite">
					{asking && (
						<div className="animate-pulse space-y-2 py-2">
							<div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
							<div className="h-3 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
						</div>
					)}

					{history.length === 0 && !asking ? (
						<p className="py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
							Tap a chip above or ask anything about the live match stats.
						</p>
					) : (
						<div className="divide-y divide-[var(--kb-border-subtle)] border-t border-[var(--kb-border-subtle)]">
							{history.map((item) => (
								<article key={item.id} className="py-2.5 text-xs first:pt-3 last:pb-0">
									<div className="flex items-start justify-between gap-2">
										<p className="font-semibold text-slate-900 dark:text-slate-200">
											{item.question}
										</p>
										<span
											className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
												item.grounded
													? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
													: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
											}`}
										>
											{item.grounded && <SqlIcon className="h-2.5 w-2.5" />}
											{item.grounded ? "SQL" : "Refused"}
										</span>
									</div>
									<p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
										{item.answer}
									</p>
								</article>
							))}
						</div>
					)}
				</div>
			</div>
		</section>
	);
}
