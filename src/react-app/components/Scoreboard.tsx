import { getOutcomeBadge, getShortTeamCode } from "../lib/cricket";
import type { Ball, Match, SocketStatus } from "../types";

interface ScoreboardProps {
	match: Match | null;
	balls: Ball[];
	socketStatus: SocketStatus;
	loading: boolean;
}

const STATUS_META: Record<SocketStatus, { label: string; dot: string; pill: string }> = {
	live: {
		label: "LIVE",
		dot: "bg-emerald-400 animate-pulse",
		pill: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30",
	},
	connecting: {
		label: "Connecting",
		dot: "bg-amber-400 animate-pulse",
		pill: "bg-amber-500/15 text-amber-300 ring-amber-400/30",
	},
	reconnecting: {
		label: "Reconnecting",
		dot: "bg-amber-400 animate-ping",
		pill: "bg-amber-500/15 text-amber-300 ring-amber-400/30",
	},
	offline: {
		label: "Offline",
		dot: "bg-rose-400",
		pill: "bg-rose-500/15 text-rose-300 ring-rose-400/30",
	},
};

export function Scoreboard({ match, balls, socketStatus, loading }: ScoreboardProps) {
	if (loading && !match) {
		return (
			<section
				aria-label="Live scoreboard loading"
				className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl"
			>
				<div className="animate-pulse space-y-4">
					<div className="h-4 w-40 rounded bg-slate-800" />
					<div className="h-10 w-48 rounded bg-slate-800" />
					<div className="h-4 w-full rounded bg-slate-800" />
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

	// Determine deliveries in the current over for the "This over" visual strip (oldest -> newest).
	const currentOverNum =
		newestBall && newestBall.innings === match.innings
			? newestBall.over_num
			: Math.floor(match.legal_balls / 6);
	const thisOverBalls = balls
		.filter((b) => b.innings === match.innings && b.over_num === currentOverNum)
		.sort((a, b) => a.seq - b.seq);

	const statusMeta = STATUS_META[socketStatus];

	return (
		<section
			aria-label="Live scoreboard"
			className="overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/35 shadow-xl"
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3 sm:px-5">
				<div className="flex min-w-0 items-center gap-2">
					<span className="truncate text-xs font-semibold uppercase tracking-wider text-slate-300">
						{match.title}
					</span>
					<span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-300">
						{match.innings === 1 ? "1st Inn" : "2nd Inn"}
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
				<div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
					<div>
						<div className="flex items-center gap-2">
							<span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-xs font-bold text-emerald-300 ring-1 ring-inset ring-emerald-500/30">
								{getShortTeamCode(battingTeam)}
							</span>
							<div>
								<p className="text-base font-semibold leading-tight text-white">{battingTeam}</p>
								<p className="text-xs text-slate-400">vs {bowlingTeam}</p>
							</div>
						</div>

						<div className="mt-3 flex items-baseline gap-3">
							<p className="tabular-nums text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
								{match.runs}
								<span className="text-slate-500">/</span>
								{match.wickets}
							</p>
							<p className="tabular-nums text-lg font-medium text-slate-300">({match.overs} ov)</p>
						</div>
					</div>

					<div className="grid grid-cols-3 gap-2 sm:min-w-[240px]">
						<div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</p>
							<p className="tabular-nums mt-0.5 text-lg font-bold text-emerald-300">
								{match.run_rate.toFixed(2)}
							</p>
						</div>
						<div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Overs</p>
							<p className="tabular-nums mt-0.5 text-lg font-bold text-white">{match.overs}</p>
						</div>
						<div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
							<p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Match</p>
							<p className="mt-0.5 truncate text-sm font-semibold capitalize text-slate-200">
								{match.status}
							</p>
						</div>
					</div>
				</div>

				{newestBall && (
					<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3.5 text-xs text-slate-300">
						<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
							<span>
								<span className="text-slate-500">Bat: </span>
								<strong className="font-semibold text-slate-100">{newestBall.batter}</strong>
							</span>
							<span>
								<span className="text-slate-500">Bowl: </span>
								<strong className="font-semibold text-slate-100">{newestBall.bowler}</strong>
							</span>
						</div>

						{thisOverBalls.length > 0 && (
							<div className="flex items-center gap-1.5" aria-label={`Over ${currentOverNum + 1} deliveries`}>
								<span className="mr-0.5 text-[11px] font-medium text-slate-400">
									Over {currentOverNum + 1}:
								</span>
								{thisOverBalls.map((b) => {
									const badge = getOutcomeBadge(b);
									return (
										<span
											key={b.seq}
											aria-label={badge.ariaLabel}
											title={`${b.over_num}.${b.ball_in_over}: ${badge.ariaLabel}`}
											className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${badge.className}`}
										>
											{badge.label}
										</span>
									);
								})}
							</div>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
