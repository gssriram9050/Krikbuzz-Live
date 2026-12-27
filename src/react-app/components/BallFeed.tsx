import { formatBallOver, getOutcomeBadge } from "../lib/cricket";
import type { Ball } from "../types";

interface BallFeedProps {
	balls: Ball[];
	loading: boolean;
}

export function BallFeed({ balls, loading }: BallFeedProps) {
	return (
		<section aria-label="Ball-by-ball commentary" className="rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-xl">
			<div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 sm:px-5">
				<h2 className="text-sm font-semibold tracking-tight text-white">Ball-by-Ball Feed</h2>
				<span className="tabular-nums text-xs text-slate-400">
					{balls.length > 0 ? `${balls.length} deliveries` : "Waiting for first ball"}
				</span>
			</div>

			{loading && balls.length === 0 ? (
				<div className="divide-y divide-slate-800/70">
					{[0, 1, 2, 3].map((i) => (
						<div key={i} className="flex animate-pulse items-start gap-3 px-4 py-3.5 sm:px-5">
							<div className="h-7 w-10 rounded bg-slate-800" />
							<div className="h-8 w-8 rounded-full bg-slate-800" />
							<div className="flex-1 space-y-2">
								<div className="h-3.5 w-36 rounded bg-slate-800" />
								<div className="h-3.5 w-4/5 rounded bg-slate-800" />
							</div>
						</div>
					))}
				</div>
			) : balls.length === 0 ? (
				<div className="px-4 py-10 text-center sm:px-5">
					<p className="text-sm font-medium text-slate-300">No deliveries yet</p>
					<p className="mt-1 text-xs text-slate-500">Live balls will appear here automatically every 3 seconds.</p>
				</div>
			) : (
				<ol aria-live="polite" aria-relevant="additions" className="divide-y divide-slate-800/70">
					{balls.map((ball, index) => {
						const badge = getOutcomeBadge(ball);
						const isNewest = index === 0;
						const runSummary = ball.is_wicket
							? "OUT"
							: ball.extra_type === "WD"
								? `WD +${ball.runs}`
								: ball.extra_type === "NB"
									? `NB +${ball.runs}`
									: `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`;

						return (
							<li
								key={ball.seq}
								className={`flex items-start gap-3 px-4 py-3.5 transition-colors sm:px-5 ${
									isNewest ? "animate-ball-arrive bg-emerald-500/[0.06]" : "hover:bg-slate-800/35"
								}`}
							>
								<div className="w-11 shrink-0 pt-0.5 text-left">
									<span className="tabular-nums text-xs font-bold text-slate-200">
										{formatBallOver(ball)}
									</span>
									<p className="tabular-nums text-[10px] text-slate-500">#{ball.seq}</p>
								</div>

								<span
									aria-label={badge.ariaLabel}
									className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${badge.className}`}
								>
									{badge.label}
								</span>

								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
										<p className="text-xs font-semibold text-slate-200">
											{ball.bowler} <span className="font-normal text-slate-500">to</span>{" "}
											{ball.batter}
										</p>
										<span className="tabular-nums text-[11px] font-medium text-slate-400">
											{runSummary}
										</span>
									</div>
									<p className="mt-1 text-sm leading-snug text-slate-300">
										{ball.commentary ?? `${ball.batter} plays ${ball.bowler}.`}
									</p>
								</div>
							</li>
						);
					})}
				</ol>
			)}
		</section>
	);
}
