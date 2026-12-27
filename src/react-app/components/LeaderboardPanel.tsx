import type { LeaderboardEntry, ScoredOverSummary } from "../types";
import { MedalIcon, TrophyIcon } from "./Icons";

interface LeaderboardPanelProps {
	leaderboard: LeaderboardEntry[];
	lastScoredOver: ScoredOverSummary | null;
	currentUserId?: string;
}

export function LeaderboardPanel({
	leaderboard,
	lastScoredOver,
	currentUserId,
}: LeaderboardPanelProps) {
	return (
		<section
			aria-label="Prediction leaderboard"
			className="rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-sm dark:shadow-lg"
		>
			<div className="flex items-center justify-between gap-2 border-b border-[var(--kb-border-subtle)] px-4 py-3">
				<h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
					Leaderboard
				</h2>
				<span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
					{leaderboard.length} {leaderboard.length === 1 ? "fan" : "fans"}
				</span>
			</div>

			{lastScoredOver && (
				<div className="border-b border-[var(--kb-border-subtle)] bg-emerald-500/[0.08] px-4 py-2 text-[11px] text-emerald-900 dark:bg-emerald-500/[0.07] dark:text-emerald-200">
					Over {lastScoredOver.over + 1} (Inn {lastScoredOver.innings}) scored:{" "}
					<strong className="font-mono tabular-nums">{lastScoredOver.runs} runs</strong> (
					{lastScoredOver.bucket})
				</div>
			)}

			{leaderboard.length === 0 ? (
				<div className="p-5 text-center">
					<TrophyIcon className="mx-auto mb-2 h-5 w-5 text-slate-400 dark:text-slate-500" />
					<p className="text-xs font-medium text-slate-700 dark:text-slate-300">
						No predictions yet
					</p>
					<p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
						Lock in an over prediction to claim #1.
					</p>
				</div>
			) : (
				<ol className="divide-y divide-[var(--kb-border-subtle)]">
					{leaderboard.map((entry) => {
						const isMe = currentUserId && entry.user_id === currentUserId;
						return (
							<li
								key={entry.user_id}
								className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${
									isMe ? "bg-emerald-500/[0.08]" : ""
								}`}
							>
								<div className="flex min-w-0 items-center gap-2.5">
									<span
										aria-label={`Rank ${entry.rank}`}
										className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums ${
											entry.rank === 1
												? "bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/30"
												: entry.rank === 2
													? "bg-slate-300 text-slate-950"
													: entry.rank === 3
														? "bg-amber-700 text-white"
														: "bg-[var(--kb-surface-muted)] text-slate-700 ring-1 ring-inset ring-[var(--kb-border)] dark:text-slate-300"
										}`}
									>
										{entry.rank === 1 ? (
											<TrophyIcon className="h-3.5 w-3.5" />
										) : entry.rank === 2 || entry.rank === 3 ? (
											<MedalIcon className="h-3.5 w-3.5" />
										) : (
											entry.rank
										)}
									</span>
									<div className="min-w-0">
										<p className="truncate font-semibold text-slate-900 dark:text-slate-100">
											{entry.name}
											{isMe && (
												<span className="ml-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
													(you)
												</span>
											)}
										</p>
										<p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
											{entry.predictions_count} picks • {entry.exact_hits} exact
										</p>
									</div>
								</div>
								<span className="font-mono tabular-nums shrink-0 rounded-lg bg-[var(--kb-surface-muted)] px-2.5 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
									{entry.points} pts
								</span>
							</li>
						);
					})}
				</ol>
			)}
		</section>
	);
}
