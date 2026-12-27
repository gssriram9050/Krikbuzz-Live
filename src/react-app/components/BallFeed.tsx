import { Fragment } from "react";
import { formatBallOver, getOutcomeBadge } from "../lib/cricket";
import type { Ball } from "../types";
import { BallIcon } from "./Icons";

interface BallFeedProps {
	balls: Ball[];
	loading: boolean;
}

function summarizeOver(balls: Ball[], startIndex: number): { runs: number; wickets: number } {
	const anchor = balls[startIndex];
	let runs = 0;
	let wickets = 0;
	for (let i = startIndex; i < balls.length; i++) {
		const b = balls[i];
		if (b.innings !== anchor.innings || b.over_num !== anchor.over_num) break;
		if (i > startIndex && b.is_legal === 1 && b.ball_in_over === 6) break;
		runs += b.runs;
		wickets += b.is_wicket;
	}
	return { runs, wickets };
}

function getNewestAccentRing(ball: Ball): string {
	if (ball.is_wicket) return "ring-1 ring-inset ring-rose-500/40";
	if (ball.runs === 6 && !ball.extra_type) return "ring-1 ring-inset ring-violet-500/35";
	if (ball.runs === 4 && !ball.extra_type) return "ring-1 ring-inset ring-emerald-500/35";
	return "";
}

export function BallFeed({ balls, loading }: BallFeedProps) {
	return (
		<section
			aria-label="Ball-by-ball commentary"
			className="rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-sm dark:shadow-lg"
		>
			<div className="flex items-center justify-between border-b border-[var(--kb-border-subtle)] px-4 py-3 sm:px-5">
				<h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
					Ball-by-Ball Feed
				</h2>
				<span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
					{balls.length > 0 ? `${balls.length} balls` : "Waiting for first ball"}
				</span>
			</div>

			{loading && balls.length === 0 ? (
				<div className="divide-y divide-[var(--kb-border-subtle)]">
					{[0, 1, 2, 3].map((i) => (
						<div key={i} className="flex animate-pulse items-start gap-3 px-4 py-3.5 sm:px-5">
							<div className="h-7 w-10 rounded bg-slate-200 dark:bg-slate-800" />
							<div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800" />
							<div className="flex-1 space-y-2">
								<div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
								<div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
							</div>
						</div>
					))}
				</div>
			) : balls.length === 0 ? (
				<div className="px-4 py-10 text-center sm:px-5">
					<BallIcon className="mx-auto mb-2 h-6 w-6 text-slate-400 dark:text-slate-500" />
					<p className="text-sm font-medium text-slate-700 dark:text-slate-300">No deliveries yet</p>
					<p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
						Live balls will appear here automatically every 3 seconds.
					</p>
				</div>
			) : (
				<ol
					aria-live="polite"
					aria-relevant="additions"
					className="divide-y divide-[var(--kb-border-subtle)] lg:max-h-[calc(100vh-12rem)] lg:min-h-[600px] lg:overflow-y-auto"
				>
					{balls.map((ball, index) => {
						const badge = getOutcomeBadge(ball);
						const isNewest = index === 0;
						const showOverDivider = ball.is_legal === 1 && ball.ball_in_over === 6;
						const overStats = showOverDivider ? summarizeOver(balls, index) : null;
						const runSummary = ball.is_wicket
							? "OUT"
							: ball.extra_type === "WD"
								? `WD +${ball.runs}`
								: ball.extra_type === "NB"
									? `NB +${ball.runs}`
									: `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`;

						return (
							<Fragment key={ball.seq}>
								{showOverDivider && overStats && (
									<li
										aria-label={`End of Over ${ball.over_num + 1}`}
										className="flex items-center justify-between gap-2 bg-[var(--kb-surface-muted)] px-4 py-2 text-[11px] font-semibold text-slate-600 sm:px-5 dark:text-slate-300"
									>
										<div className="flex min-w-0 flex-1 items-center gap-2">
											<span className="shrink-0">
												End of Over {ball.over_num + 1} • Inn {ball.innings}
											</span>
											<span className="h-px flex-1 bg-[var(--kb-border)]" aria-hidden="true" />
										</div>
										<span className="font-mono tabular-nums shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
											{overStats.runs} {overStats.runs === 1 ? "run" : "runs"}
											{overStats.wickets > 0 ? ` • ${overStats.wickets}W` : ""}
										</span>
									</li>
								)}
								<li
									className={`flex items-start gap-3 px-4 py-3.5 transition-colors sm:px-5 ${
										isNewest
											? `animate-ball-arrive bg-emerald-500/[0.08] dark:bg-emerald-500/[0.07] ${getNewestAccentRing(ball)}`
											: "hover:bg-slate-200/40 dark:hover:bg-white/[0.03]"
									}`}
								>
									<div className="w-12 shrink-0 pt-0.5 text-left">
										<span className="font-mono tabular-nums text-xs font-bold text-slate-800 dark:text-slate-200">
											{formatBallOver(ball)}
										</span>
										<p className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
											#{ball.seq}
										</p>
									</div>

									<span
										aria-label={badge.ariaLabel}
										className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold tabular-nums ${badge.className}`}
									>
										{badge.label}
									</span>

									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
											<p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
												{ball.bowler}{" "}
												<span className="font-normal text-slate-500 dark:text-slate-400">to</span>{" "}
												{ball.batter}
											</p>
											<span className="font-mono tabular-nums text-[11px] font-medium text-slate-600 dark:text-slate-400">
												{runSummary}
											</span>
										</div>
										<p className="mt-1 text-sm leading-snug text-slate-700 dark:text-slate-300">
											{ball.commentary ?? `${ball.batter} plays ${ball.bowler}.`}
										</p>
									</div>
								</li>
							</Fragment>
						);
					})}
				</ol>
			)}
		</section>
	);
}
