import type { Ball } from "../types";

export function formatOvers(legalBalls: number): string {
	const safe = Math.max(0, Math.floor(legalBalls));
	return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
	if (legalBalls <= 0) return 0;
	return Math.round((runs / (legalBalls / 6)) * 100) / 100;
}

export function formatBallOver(ball: Ball): string {
	return `${ball.over_num}.${ball.ball_in_over}`;
}

export interface OutcomeBadgeStyle {
	label: string;
	className: string;
	ariaLabel: string;
}

export function getOutcomeBadge(ball: Ball): OutcomeBadgeStyle {
	if (ball.is_wicket) {
		return {
			label: "W",
			className: "bg-rose-600 text-white shadow-sm shadow-rose-500/25 dark:bg-rose-500",
			ariaLabel: "Wicket",
		};
	}
	if (ball.extra_type === "WD") {
		return {
			label: "WD",
			className:
				"bg-sky-100 text-sky-800 ring-1 ring-inset ring-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-400/40",
			ariaLabel: `Wide, ${ball.runs} extra run`,
		};
	}
	if (ball.extra_type === "NB") {
		return {
			label: "NB",
			className:
				"bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-400/40",
			ariaLabel: `No ball, ${ball.runs} total runs`,
		};
	}
	if (ball.runs === 6) {
		return {
			label: "6",
			className: "bg-violet-600 text-white shadow-sm shadow-violet-500/25 dark:bg-violet-500",
			ariaLabel: "Six runs",
		};
	}
	if (ball.runs === 4) {
		return {
			label: "4",
			className:
				"bg-emerald-600 text-white font-bold shadow-sm shadow-emerald-500/25 dark:bg-emerald-500 dark:text-slate-950",
			ariaLabel: "Four runs",
		};
	}
	if (ball.runs === 0) {
		return {
			label: "•",
			className:
				"bg-slate-200/75 text-slate-600 ring-1 ring-inset ring-slate-300/80 dark:bg-white/[0.06] dark:text-slate-400 dark:ring-white/10",
			ariaLabel: "Dot ball",
		};
	}
	return {
		label: String(ball.runs),
		className:
			"bg-slate-200/75 text-slate-800 ring-1 ring-inset ring-slate-300/90 dark:bg-white/[0.09] dark:text-slate-100 dark:ring-white/15",
		ariaLabel: `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`,
	};
}

export function getShortTeamCode(name: string): string {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.map((part) => part[0]?.toUpperCase() ?? "")
		.join("")
		.slice(0, 3);
}
