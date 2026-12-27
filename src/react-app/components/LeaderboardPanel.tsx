import type { LeaderboardEntry, ScoredOverSummary } from "../types";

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
			className="rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-xl"
		>
			<div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
				<h2 className="text-sm font-semibold tracking-tight text-white">Leaderboard</h2>
				<span className="tabular-nums text-[11px] text-slate-400">
					{leaderboard.length} {leaderboard.length === 1 ? "fan" : "fans"}
				</span>
			</div>

			{lastScoredOver && (
				<div className="border-b border-slate-800/70 bg-emerald-500/[0.06] px-4 py-2 text-[11px] text-emerald-200">
					Over {lastScoredOver.over + 1} (Inn {lastScoredOver.innings}) scored:{" "}
					<strong className="tabular-nums">{lastScoredOver.runs} runs</strong> ({lastScoredOver.bucket})
				</div>
			)}

			{leaderboard.length === 0 ? (
				<div className="px-4 py-6 text-center">
					<p className="text-xs font-medium text-slate-300">No predictions yet</p>
					<p className="mt-1 text-[11px] text-slate-500">
						Lock in an over prediction to claim #1.
					</p>
				</div>
			) : (
				<ol className="divide-y divide-slate-800/70">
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
										className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
											entry.rank === 1
												? "bg-amber-400 text-slate-950"
												: entry.rank === 2
													? "bg-slate-300 text-slate-950"
													: entry.rank === 3
														? "bg-amber-700 text-white"
														: "bg-slate-800 text-slate-300"
										}`}
									>
										{entry.rank}
									</span>
									<div className="min-w-0">
										<p className="truncate font-semibold text-slate-100">
											{entry.name}
											{isMe && (
												<span className="ml-1.5 text-[10px] font-medium text-emerald-300">
													(you)
												</span>
											)}
										</p>
										<p className="text-[10px] text-slate-400">
											{entry.predictions_count} picks • {entry.exact_hits} exact
										</p>
									</div>
								</div>
								<span className="tabular-nums shrink-0 rounded-lg bg-slate-950/80 px-2.5 py-1 text-xs font-extrabold text-emerald-300 ring-1 ring-inset ring-slate-800">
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
