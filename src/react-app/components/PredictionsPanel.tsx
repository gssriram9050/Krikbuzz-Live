import { useCallback, useEffect, useState } from "react";
import type {
	AuthState,
	Match,
	Prediction,
	PredictionBucket,
	ScoredOverSummary,
} from "../types";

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

	if (!match) return null;

	// An over is locked as soon as its first legal ball is bowled (legal_balls > over * 6).
	const nextOpenOver =
		match.legal_balls === 0 ? 0 : Math.floor((match.legal_balls - 1) / 6) + 1;
	const targetInnings = nextOpenOver >= 20 ? (match.innings === 1 ? 2 : 1) : match.innings;
	const targetOver = nextOpenOver >= 20 ? 0 : nextOpenOver;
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
			className="rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-xl"
		>
			<div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
				<div>
					<h2 className="text-sm font-semibold tracking-tight text-white">Predict Next Over</h2>
					<p className="text-[11px] text-slate-400">
						10 pts exact • 3 pts adjacent
					</p>
				</div>
				<span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-400/30">
					Inn {targetInnings} • Over {targetOver + 1}
				</span>
			</div>

			<div className="space-y-3 p-4">
				{currentOverInProgress !== null && (
					<div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">
						<span>
							Over {currentOverInProgress + 1} is{" "}
							<strong className="text-amber-300">locked</strong> (in progress)
						</span>
						{ballsUntilLock !== null && (
							<span className="tabular-nums text-slate-400">
								Over {targetOver + 1} locks in {ballsUntilLock}{" "}
								{ballsUntilLock === 1 ? "ball" : "balls"}
							</span>
						)}
					</div>
				)}

				{existingForTarget ? (
					<div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
						<p className="font-semibold text-emerald-200">
							Pick submitted for Over {targetOver + 1}:{" "}
							<span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-white">
								{existingForTarget.bucket} runs
							</span>
						</p>
						<p className="mt-1 text-emerald-300/80">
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
										className={`rounded-xl border px-2.5 py-2.5 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
											active
												? "border-emerald-400 bg-emerald-500/15 text-white"
												: "border-slate-700/90 bg-slate-950/60 text-slate-300 hover:border-slate-600"
										}`}
									>
										<span className="block text-sm font-extrabold tabular-nums">{b.label}</span>
										<span className="mt-0.5 block text-[10px] text-slate-400">{b.desc}</span>
									</button>
								);
							})}
						</div>

						<button
							type="button"
							onClick={handleSubmit}
							disabled={submitting}
							className="w-full rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60"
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
								? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
								: "border border-rose-500/40 bg-rose-500/10 text-rose-200"
						}`}
					>
						{feedback.text}
					</p>
				)}

				{auth && predictions.length > 0 && (
					<div className="border-t border-slate-800/80 pt-3">
						<p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
							Your Picks
						</p>
						<ul className="space-y-1.5">
							{predictions.slice(0, 5).map((p) => (
								<li
									key={p.id}
									className="flex items-center justify-between rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-xs"
								>
									<span className="text-slate-300">
										Inn {p.innings} • Ov {p.over_num + 1}{" "}
										<span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-white">
											{p.bucket}
										</span>
									</span>
									{p.points === null ? (
										<span className="text-[11px] font-medium text-amber-300">Pending</span>
									) : (
										<span
											className={`tabular-nums rounded px-1.5 py-0.5 text-[11px] font-bold ${
												p.points === 10
													? "bg-emerald-500/20 text-emerald-300"
													: p.points === 3
														? "bg-sky-500/20 text-sky-300"
														: "bg-slate-800 text-slate-400"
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
