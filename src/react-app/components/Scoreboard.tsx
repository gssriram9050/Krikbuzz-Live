import { getOutcomeBadge } from "../lib/cricket";
import type { Ball, Match, SocketStatus } from "../types";
import { BallIcon, BatIcon } from "./Icons";
import { TeamLogo } from "./TeamLogo";

interface ScoreboardProps {
	match: Match | null;
	balls: Ball[];
	socketStatus: SocketStatus;
	loading: boolean;
}

const STATUS_META: Record<SocketStatus, { label: string; dot: string; pill: string }> = {
	live: {
		label: "LIVE",
		dot: "bg-emerald-500 animate-pulse dark:bg-emerald-400",
		pill: "bg-emerald-50 text-emerald-700 ring-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
	},
	connecting: {
		label: "Connecting",
		dot: "bg-amber-500 animate-pulse dark:bg-amber-400",
		pill: "bg-amber-50 text-amber-700 ring-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
	},
	reconnecting: {
		label: "Reconnecting",
		dot: "bg-amber-500 animate-ping dark:bg-amber-400",
		pill: "bg-amber-50 text-amber-700 ring-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
	},
	offline: {
		label: "Offline",
		dot: "bg-rose-500 dark:bg-rose-400",
		pill: "bg-rose-50 text-rose-700 ring-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
	},
};

export function Scoreboard({ match, balls, socketStatus, loading }: ScoreboardProps) {
	if (loading && !match) {
		return (
			<section
				aria-label="Live scoreboard loading"
				className="rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] p-5 shadow-sm dark:shadow-lg"
			>
				<div className="animate-pulse space-y-4">
					<div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
					<div className="h-10 w-48 rounded bg-slate-200 dark:bg-slate-800" />
					<div className="h-4 w-full rounded bg-slate-200 dark:bg-slate-800" />
				</div>
			</section>
		);
	}

	if (!match) {
		return null;
	}

	const battingTeam = match.innings === 1 ? match.team_a : match.team_b;
	const bowlingTeam = match.innings === 1 ? match.team_b : match.team_a;
	const newestBall = balls[0] ?? null;

	const currentOverNum =
		newestBall && newestBall.innings === match.innings
			? newestBall.over_num
			: Math.floor(match.legal_balls / 6);
	// Walk newest-first and stop at the innings/over boundary so prior demo-loop cycles never leak in.
	const thisOverBalls: Ball[] = [];
	for (let i = 0; i < balls.length; i++) {
		const b = balls[i];
		if (b.innings !== match.innings || b.over_num !== currentOverNum) break;
		if (i > 0 && b.is_legal === 1 && b.ball_in_over === 6) break;
		thisOverBalls.push(b);
	}
	thisOverBalls.reverse();
	const thisOverRuns = thisOverBalls.reduce((sum, b) => sum + b.runs, 0);
	const legalInOver = thisOverBalls.filter((b) => b.is_legal === 1).length;
	const remainingLegalSlots = Math.max(0, 6 - legalInOver);

	const statusMeta = STATUS_META[socketStatus];

	return (
		<section
			aria-label="Live scoreboard"
			className="overflow-hidden rounded-2xl border border-[var(--kb-border)] bg-[var(--kb-surface)] bg-gradient-to-br from-[var(--kb-surface)] via-[var(--kb-surface)] to-emerald-500/[0.06] shadow-sm dark:to-emerald-400/[0.07] dark:shadow-lg"
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kb-border-subtle)] px-4 py-3 sm:px-5">
				<div className="flex min-w-0 items-center gap-2 text-xs">
					<span className="truncate font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
						{match.title}
					</span>
					<span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
						•
					</span>
					<span className="shrink-0 font-medium text-slate-600 dark:text-slate-300">
						{match.innings === 1 ? "1st Innings" : "2nd Innings • Chase"}
					</span>
				</div>

				<div
					role="status"
					aria-live="polite"
					className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusMeta.pill}`}
				>
					<span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
					{statusMeta.label}
				</div>
			</div>

			<div className="p-4 sm:p-5">
				<div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
					<div>
						<div className="flex items-center gap-3">
							<TeamLogo name={battingTeam} size="md" />
							<div className="min-w-0">
								<p className="truncate text-base font-semibold leading-tight text-slate-900 dark:text-slate-50">
									{battingTeam}
								</p>
								<div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
									<span>vs</span>
									<TeamLogo name={bowlingTeam} size="sm" className="!h-4 !w-4" />
									<span className="truncate">{bowlingTeam}</span>
								</div>
							</div>
						</div>

						<div className="mt-3.5 flex items-baseline gap-3">
							<p
								key={`${match.innings}:${match.runs}/${match.wickets}`}
								className="animate-score-tick tabular-nums origin-left text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-slate-50"
							>
								{match.runs}
								<span className="text-slate-400 dark:text-slate-500">/</span>
								{match.wickets}
							</p>
							<p className="font-mono tabular-nums text-base font-medium text-slate-600 sm:text-lg dark:text-slate-300">
								({match.overs} ov)
							</p>
						</div>
					</div>

					<div className="grid grid-cols-3 divide-x divide-[var(--kb-border-subtle)] border-t border-[var(--kb-border-subtle)] pt-3 sm:min-w-[240px] sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
						<div className="pr-3">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
								CRR
							</p>
							<p className="font-mono tabular-nums mt-0.5 text-lg font-bold text-emerald-700 dark:text-emerald-300">
								{match.run_rate.toFixed(2)}
							</p>
						</div>
						<div className="px-3">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
								Overs
							</p>
							<p className="font-mono tabular-nums mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
								{match.overs}
							</p>
						</div>
						<div className="pl-3">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
								This Over
							</p>
							<p className="font-mono tabular-nums mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
								{thisOverRuns}
							</p>
						</div>
					</div>
				</div>

				{newestBall && (
					<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--kb-border-subtle)] pt-3.5 text-xs text-slate-700 dark:text-slate-300">
						<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
							<span className="inline-flex items-center gap-1.5">
								<BatIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
								<strong className="font-semibold text-slate-900 dark:text-slate-100">
									{newestBall.batter}
								</strong>
								<span
									aria-hidden="true"
									className="h-1.5 w-1.5 rounded-full bg-emerald-500"
									title="On strike"
								/>
							</span>
							<span className="inline-flex items-center gap-1.5">
								<BallIcon className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
								<strong className="font-semibold text-slate-900 dark:text-slate-100">
									{newestBall.bowler}
								</strong>
							</span>
						</div>

						{thisOverBalls.length > 0 && (
							<div
								className="flex flex-wrap items-center gap-1.5"
								aria-label={`Over ${currentOverNum + 1} tracker`}
							>
								<span className="mr-0.5 font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
									Ov {currentOverNum + 1}:
								</span>
								{thisOverBalls.map((b) => {
									const badge = getOutcomeBadge(b);
									return (
										<span
											key={b.seq}
											aria-label={badge.ariaLabel}
											title={`${b.over_num}.${b.ball_in_over}: ${badge.ariaLabel}`}
											className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums transition-transform duration-150 ${badge.className}`}
										>
											{badge.label}
										</span>
									);
								})}
								{Array.from({ length: remainingLegalSlots }).map((_, slotIdx) => (
									<span
										key={`empty-${slotIdx}`}
										aria-hidden="true"
										className="inline-flex h-6 w-6 rounded-full border border-dashed border-slate-300/90 dark:border-white/15"
									/>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
