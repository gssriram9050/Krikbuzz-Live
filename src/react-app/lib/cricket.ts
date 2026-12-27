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
			className: "bg-rose-500 text-white shadow-sm shadow-rose-500/30",
			ariaLabel: "Wicket",
		};
	}
	if (ball.extra_type === "WD") {
		return {
			label: "WD",
			className: "bg-sky-500/20 text-sky-300 ring-1 ring-inset ring-sky-400/40",
			ariaLabel: `Wide, ${ball.runs} extra run`,
		};
	}
	if (ball.extra_type === "NB") {
		return {
			label: "NB",
			className: "bg-amber-500/20 text-amber-300 ring-1 ring-inset ring-amber-400/40",
			ariaLabel: `No ball, ${ball.runs} total runs`,
		};
	}
	if (ball.runs === 6) {
		return {
			label: "6",
			className: "bg-violet-500 text-white shadow-sm shadow-violet-500/30",
			ariaLabel: "Six runs",
		};
	}
	if (ball.runs === 4) {
		return {
			label: "4",
			className: "bg-emerald-500 text-slate-950 font-bold shadow-sm shadow-emerald-500/30",
			ariaLabel: "Four runs",
		};
	}
	if (ball.runs === 0) {
		return {
			label: "•",
			className: "bg-slate-800 text-slate-400 ring-1 ring-inset ring-slate-700",
			ariaLabel: "Dot ball",
		};
	}
	return {
		label: String(ball.runs),
		className: "bg-slate-800 text-slate-100 ring-1 ring-inset ring-slate-600/80",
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
