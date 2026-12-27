import { useCallback, useEffect, useState } from "react";
import type {
	AuthState,
	Match,
	Prediction,
	PredictionBucket,
	ScoredOverSummary,
} from "../types";
import { LockIcon } from "./Icons";

interface PredictionsPanelProps {
	match: Match | null;
	auth: AuthState | null;
	lastScoredOver: ScoredOverSummary | null;
	onRequireAuth: () => void;
	onPredicted: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
	{ value: "0-5", label: "0–5", desc: "Tight over" },
	{ value: "6-10", label: "6–10", desc: "Balanced" },
	{ value: "11+", label: "11+", desc: "Big over" },
];

export function PredictionsPanel({
	match,
	auth,
	lastScoredOver,
	onRequireAuth,
	onPredicted,
}: PredictionsPanelProps) {
	const [predictions, setPredictions] = useState<Prediction[]>([]);
	const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>("6-10");
	const [submitting, setSubmitting] = useState(false);
	const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

	const loadPredictions = useCallback(async () => {
		if (!match || !auth?.token) {
			setPredictions([]);
			return;
		}
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(match.id)}/predictions`, {
				headers: { Authorization: `Bearer ${auth.token}` },
			});
			if (!res.ok) return;
			const data = (await res.json()) as { predictions: Prediction[] };
			setPredictions(data.predictions);
		} catch {
			// Ignore transient error
		}
	}, [match, auth?.token]);

	useEffect(() => {
		void loadPredictions();
	}, [loadPredictions, lastScoredOver?.over, lastScoredOver?.innings]);

	const nextOpenOver =
		match ? (match.legal_balls === 0 ? 0 : Math.floor((match.legal_balls - 1) / 6) + 1) : 0;
	const targetInnings = match
		? nextOpenOver >= 20
			? match.innings === 1
				? 2
				: 1
			: match.innings
		: 1;
	const targetOver = nextOpenOver >= 20 ? 0 : nextOpenOver;

	useEffect(() => {
		setFeedback(null);
	}, [auth?.user.id, match?.id, targetInnings, targetOver]);

	if (!match) return null;

	// An over is locked as soon as its first legal ball is bowled (legal_balls > over * 6).
	const currentOverInProgress =
		match.legal_balls > 0 && match.legal_balls % 6 !== 0
			? Math.floor((match.legal_balls - 1) / 6)
			: null;

	const existingForTarget = predictions.find(
		(p) => p.innings === targetInnings && p.over_num === targetOver,
	);
	const ballsUntilLock =
		targetInnings === match.innings ? Math.max(0, targetOver * 6 - match.legal_balls + 1) : null;

	const handleSubmit = async () => {
		if (!auth?.token) {
			onRequireAuth();
			return;
		}
		setSubmitting(true);
		setFeedback(null);
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(match.id)}/predictions`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${auth.token}`,
				},
				body: JSON.stringify({
					innings: targetInnings,
					over: targetOver,
					bucket: selectedBucket,
				}),
			});
			const data = (await res.json()) as { prediction?: Prediction; error?: string };
			if (!res.ok || !data.prediction) {
				setFeedback({ kind: "err", text: data.error ?? `Failed (${res.status})` });
				return;
			}
			setPredictions((prev) => [data.prediction!, ...prev]);
			setFeedback({
				kind: "ok",
				text: `Locked in "${selectedBucket}" for Inn ${targetInnings}, Over ${targetOver + 1}.`,
			});
			onPredicted();
		} catch {
			setFeedback({ kind: "err", text: "Network error submitting prediction." });
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<section
			aria-label="Over predictions"
			className="rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-sm dark:shadow-lg"
		>
			<div className="flex items-center justify-between gap-2 border-b border-[var(--kb-border-subtle)] px-4 py-3">
				<div>
					<h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
						Predict Next Over
					</h2>
					<p className="text-[11px] text-slate-500 dark:text-slate-400">
						10 pts exact • 3 pts adjacent
					</p>
				</div>
				<span className="font-mono tabular-nums rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30">
					Inn {targetInnings} • Ov {targetOver + 1}
				</span>
			</div>

			<div className="space-y-3 p-4">
				{currentOverInProgress !== null && (
					<div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
						<span className="inline-flex items-center gap-1.5">
							<LockIcon className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
							<span>
								Over {currentOverInProgress + 1} is{" "}
								<strong className="text-amber-700 dark:text-amber-300">locked</strong> (in progress)
							</span>
						</span>
						{ballsUntilLock !== null && (
							<span className="font-mono tabular-nums">
								Ov {targetOver + 1} locks in {ballsUntilLock}b
							</span>
						)}
					</div>
				)}

				{existingForTarget ? (
					<div className="rounded-xl bg-emerald-500/10 px-3.5 py-3 text-xs">
						<p className="font-semibold text-emerald-900 dark:text-emerald-200">
							Pick submitted for Over {targetOver + 1}:{" "}
							<span className="font-mono tabular-nums rounded bg-emerald-600 px-1.5 py-0.5 font-bold text-white dark:bg-emerald-500/25">
								{existingForTarget.bucket} runs
							</span>
						</p>
						<p className="mt-1 text-emerald-800 dark:text-emerald-300/80">
							Points awarded automatically after the 6th legal ball of Over {targetOver + 1}.
						</p>
					</div>
				) : (
					<>
						<div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket">
							{BUCKETS.map((b) => {
								const active = selectedBucket === b.value;
								return (
									<button
										key={b.value}
										type="button"
										role="radio"
										aria-checked={active}
										onClick={() => setSelectedBucket(b.value)}
										className={`rounded-xl border px-2.5 py-2.5 text-center transition-all duration-150 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400 ${
											active
												? "border-emerald-500 bg-emerald-500/10 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-white"
												: "border-[var(--kb-border)] bg-[var(--kb-surface-muted)] text-slate-700 hover:border-slate-400/70 dark:text-slate-300 dark:hover:border-white/25"
										}`}
									>
										<span className="font-mono block text-sm font-extrabold tabular-nums">
											{b.label}
										</span>
										<span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
											{b.desc}
										</span>
									</button>
								);
							})}
						</div>

						<button
							type="button"
							onClick={handleSubmit}
							disabled={submitting}
							className="w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus:ring-emerald-400"
						>
							{!auth
								? "Sign in to lock prediction"
								: submitting
									? "Submitting..."
									: `Predict ${selectedBucket} runs for Over ${targetOver + 1}`}
						</button>
					</>
				)}

				{feedback && (
					<p
						role={feedback.kind === "err" ? "alert" : "status"}
						className={`rounded-lg px-3 py-2 text-xs ${
							feedback.kind === "ok"
								? "bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
								: "bg-rose-500/10 text-rose-800 dark:text-rose-200"
						}`}
					>
						{feedback.text}
					</p>
				)}

				{auth && predictions.length > 0 && (
					<div className="border-t border-[var(--kb-border-subtle)] pt-3">
						<p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
							Your Picks
						</p>
						<ul className="divide-y divide-[var(--kb-border-subtle)]">
							{predictions.slice(0, 5).map((p) => (
								<li
									key={p.id}
									className="flex items-center justify-between py-2 text-xs first:pt-1 last:pb-0"
								>
									<span className="text-slate-700 dark:text-slate-300">
										Inn {p.innings} • Ov {p.over_num + 1}{" "}
										<span className="font-mono ml-1 rounded bg-[var(--kb-surface-muted)] px-1.5 py-0.5 font-semibold text-slate-900 dark:text-white">
											{p.bucket}
										</span>
									</span>
									{p.points === null ? (
										<span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
											Pending
										</span>
									) : (
										<span
											className={`font-mono tabular-nums rounded px-1.5 py-0.5 text-[11px] font-bold ${
												p.points === 10
													? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
													: p.points === 3
														? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300"
														: "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-400"
											}`}
										>
											+{p.points} pts
										</span>
									)}
								</li>
							))}
						</ul>
					</div>
				)}
			</div>
		</section>
	);
}
