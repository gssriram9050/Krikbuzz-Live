import { useEffect, useState } from "react";
import { AskPanel } from "./components/AskPanel";
import { AuthModal } from "./components/AuthModal";
import { BallFeed } from "./components/BallFeed";
import { ChatPanel } from "./components/ChatPanel";
import { LogoutIcon, UserIcon } from "./components/Icons";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { Logo } from "./components/Logo";
import { PredictionsPanel } from "./components/PredictionsPanel";
import { Scoreboard } from "./components/Scoreboard";
import { useMatchSocket } from "./hooks/useMatchSocket";
import type { AuthState, Ball, Match } from "./types";

const AUTH_STORAGE_KEY = "krikbuzz_auth";
const THEME_STORAGE_KEY = "krikbuzz_theme";
const DEFAULT_MATCH_ID = "demo";

type MobileTab = "feed" | "predict" | "chat" | "leaderboard" | "ask";
type Theme = "dark" | "light";
type AuthMode = "login" | "signup";

function readStoredAuth(): AuthState | null {
	try {
		const raw = localStorage.getItem(AUTH_STORAGE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as AuthState;
		if (parsed?.token && parsed?.user?.id) return parsed;
		return null;
	} catch {
		return null;
	}
}

function readInitialTheme(): Theme {
	try {
		const stored = localStorage.getItem(THEME_STORAGE_KEY);
		if (stored === "light") return "light";
	} catch {
		// Ignore storage errors
	}
	return "dark";
}

export default function App() {
	const [matchId, setMatchId] = useState(DEFAULT_MATCH_ID);
	const [mobileTab, setMobileTab] = useState<MobileTab>("feed");
	const [theme, setTheme] = useState<Theme>(() => readInitialTheme());
	const [auth, setAuth] = useState<AuthState | null>(() => readStoredAuth());
	const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
	const [simulating, setSimulating] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);

	const {
		matches,
		match,
		balls,
		leaderboard,
		lastScoredOver,
		chatMessages,
		loading,
		error,
		socketStatus,
		refresh,
		ingestBall,
		ingestChat,
		refreshLeaderboard,
	} = useMatchSocket(matchId);

	useEffect(() => {
		const isDark = theme === "dark";
		document.documentElement.classList.toggle("dark", isDark);
		try {
			localStorage.setItem(THEME_STORAGE_KEY, theme);
		} catch {
			// Ignore storage errors
		}
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) {
			meta.setAttribute("content", isDark ? "#0b0f14" : "#f1f5f9");
		}
	}, [theme]);

	useEffect(() => {
		if (!auth?.token) return;
		let cancelled = false;
		fetch("/api/auth/me", {
			headers: { Authorization: `Bearer ${auth.token}` },
		})
			.then(async (res) => {
				if (cancelled) return;
				if (res.status === 401 || res.status === 404) {
					localStorage.removeItem(AUTH_STORAGE_KEY);
					setAuth(null);
					return;
				}
				if (!res.ok) return;
				const data = (await res.json()) as { user: AuthState["user"] };
				const nextAuth = { token: auth.token, user: data.user };
				localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
				setAuth(nextAuth);
			})
			.catch(() => {
				// Keep cached session on transient offline error
			});
		return () => {
			cancelled = true;
		};
	}, [auth?.token]);

	const handleAuthSuccess = (next: AuthState) => {
		localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
		setAuth(next);
		setActionError(null);
	};

	const handleLogout = () => {
		localStorage.removeItem(AUTH_STORAGE_KEY);
		setAuth(null);
		setActionError(null);
	};

	const handleSimulate = async () => {
		if (!auth?.token) return;
		setSimulating(true);
		setActionError(null);
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
				method: "POST",
				headers: { Authorization: `Bearer ${auth.token}` },
			});
			const data = (await res.json()) as { ball?: Ball; match?: Match; error?: string };
			if (!res.ok) {
				throw new Error(data.error ?? `Failed to simulate (${res.status})`);
			}
			if (data.ball) {
				ingestBall(data.ball, data.match);
			}
		} catch (err) {
			setActionError(err instanceof Error ? err.message : "Simulate failed");
		} finally {
			setSimulating(false);
		}
	};

	const toggleTheme = () => {
		setTheme((prev) => (prev === "dark" ? "light" : "dark"));
	};

	return (
		<div className="flex min-h-screen flex-col bg-[var(--kb-canvas)] text-slate-900 transition-colors duration-150 dark:text-slate-100">
			<header className="sticky top-0 z-30 border-b border-[var(--kb-border)] bg-[var(--kb-surface)]/92 backdrop-blur">
				<div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
					<div className="flex min-w-0 items-center gap-2.5">
						<Logo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
						<h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900 sm:text-base dark:text-slate-50">
							Krikbuzz Live
						</h1>
					</div>

					<div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
						{auth?.user.role === "admin" && (
							<button
								type="button"
								onClick={handleSimulate}
								disabled={simulating}
								className="rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-500/35 transition hover:bg-amber-500/25 disabled:opacity-60 sm:px-3 dark:text-amber-300 dark:ring-amber-400/35"
							>
								{simulating ? "Bowling..." : "Next Ball"}
							</button>
						)}

						<button
							type="button"
							onClick={toggleTheme}
							aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
							title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
							className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] text-slate-700 transition hover:bg-slate-200/70 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:text-slate-300 dark:hover:bg-white/10 dark:focus:ring-emerald-400"
						>
							{theme === "dark" ? (
								<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
									<circle cx="10" cy="10" r="3.5" stroke="currentColor" strokeWidth="1.7" />
									<path
										d="M10 2.5v1.7M10 15.8v1.7M2.5 10h1.7M15.8 10h1.7M4.7 4.7l1.2 1.2M14.1 14.1l1.2 1.2M15.3 4.7l-1.2 1.2M5.9 14.1l-1.2 1.2"
										stroke="currentColor"
										strokeWidth="1.7"
										strokeLinecap="round"
									/>
								</svg>
							) : (
								<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
									<path
										d="M16.2 12.6A6.5 6.5 0 0 1 7.4 3.8a6.7 6.7 0 1 0 8.8 8.8Z"
										stroke="currentColor"
										strokeWidth="1.7"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							)}
						</button>

						{auth ? (
							<div className="flex items-center gap-2">
								<span className="hidden max-w-[130px] items-center gap-1.5 truncate text-xs font-medium text-slate-700 sm:inline-flex dark:text-slate-300">
									<UserIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
									<span className="truncate">{auth.user.name}</span>
									{auth.user.role === "admin" && (
										<span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] text-amber-800 dark:text-amber-300">
											admin
										</span>
									)}
								</span>
								<button
									type="button"
									onClick={handleLogout}
									className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--kb-border)] bg-[var(--kb-surface-muted)] px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70 focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:px-3 dark:text-slate-200 dark:hover:bg-white/10 dark:focus:ring-emerald-400"
								>
									<LogoutIcon className="h-3.5 w-3.5" />
									<span>Log out</span>
								</button>
							</div>
						) : (
							<div className="flex items-center gap-1.5">
								<button
									type="button"
									onClick={() => setAuthModalMode("login")}
									className="rounded-lg border border-[var(--kb-border)] bg-transparent px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/60 focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:px-3 dark:text-slate-200 dark:hover:bg-white/10 dark:focus:ring-emerald-400"
								>
									Sign In
								</button>
								<button
									type="button"
									onClick={() => setAuthModalMode("signup")}
									className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:px-3 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus:ring-emerald-400"
								>
									Sign Up
								</button>
							</div>
						)}
					</div>
				</div>
			</header>

			<main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-6">
				{matches.length > 1 && (
					<nav aria-label="Select match" className="flex gap-2 overflow-x-auto pb-1">
						{matches.map((m) => (
							<button
								key={m.id}
								type="button"
								onClick={() => setMatchId(m.id)}
								className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
									m.id === matchId
										? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950"
										: "border border-[var(--kb-border)] bg-[var(--kb-surface)] text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/5"
								}`}
							>
								{m.title}
							</button>
						))}
					</nav>
				)}

				{(error || actionError) && (
					<div
						role="alert"
						className="flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
					>
						<span>{actionError ?? error}</span>
						<button
							type="button"
							onClick={() => {
								setActionError(null);
								void refresh();
							}}
							className="shrink-0 rounded-md bg-rose-200/70 px-2.5 py-1 font-semibold hover:bg-rose-300/70 dark:bg-rose-500/20 dark:hover:bg-rose-500/30"
						>
							Retry
						</button>
					</div>
				)}

				<Scoreboard match={match} balls={balls} socketStatus={socketStatus} loading={loading} />

				{/* Mobile section switcher */}
				<div
					role="tablist"
					aria-label="Match sections"
					className="grid grid-cols-5 gap-1 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] p-1 shadow-sm lg:hidden dark:shadow-none"
				>
					{(
						[
							["feed", "Feed"],
							["predict", "Predict"],
							["chat", "Chat"],
							["leaderboard", "Top Fans"],
							["ask", "Ask AI"],
						] as const
					).map(([id, label]) => (
						<button
							key={id}
							id={`tab-${id}`}
							type="button"
							role="tab"
							aria-selected={mobileTab === id}
							aria-controls={`panel-${id}`}
							onClick={() => setMobileTab(id)}
							className={`rounded-lg px-1 py-2.5 text-[11px] font-semibold transition-all duration-150 active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400 ${
								mobileTab === id
									? "bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950"
									: "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
							}`}
						>
							{label}
						</button>
					))}
				</div>

				<div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
					<div
						id="panel-feed"
						className={`lg:sticky lg:top-20 lg:col-span-7 ${mobileTab === "feed" ? "block" : "hidden lg:block"}`}
					>
						<BallFeed balls={balls} loading={loading} />
					</div>

					<div className="space-y-4 lg:col-span-5">
						<div id="panel-ask" className={mobileTab === "ask" ? "block" : "hidden lg:block"}>
							<AskPanel matchId={matchId} />
						</div>
						<div id="panel-predict" className={mobileTab === "predict" ? "block" : "hidden lg:block"}>
							<PredictionsPanel
								match={match}
								auth={auth}
								lastScoredOver={lastScoredOver}
								onRequireAuth={() => setAuthModalMode("login")}
								onPredicted={() => void refreshLeaderboard()}
							/>
						</div>
						<div id="panel-chat" className={mobileTab === "chat" ? "block" : "hidden lg:block"}>
							<ChatPanel
								matchId={matchId}
								messages={chatMessages}
								auth={auth}
								onRequireAuth={() => setAuthModalMode("login")}
								onSent={ingestChat}
							/>
						</div>
						<div id="panel-leaderboard" className={mobileTab === "leaderboard" ? "block" : "hidden lg:block"}>
							<LeaderboardPanel
								leaderboard={leaderboard}
								lastScoredOver={lastScoredOver}
								currentUserId={auth?.user.id}
							/>
						</div>
					</div>
				</div>
			</main>

			<footer className="mt-auto border-t border-[var(--kb-border)] bg-[var(--kb-surface)]/75">
				<div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 dark:text-slate-400">
					<div className="flex items-center gap-2">
						<Logo className="h-5 w-5 shrink-0" />
						<span className="font-semibold text-slate-800 dark:text-slate-200">Krikbuzz Live</span>
						<span aria-hidden="true">•</span>
						<span>Real-Time Cricket &amp; AI Match Centre</span>
					</div>
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
						<span>Powered by Cloudflare Workers, D1, Durable Objects &amp; Workers AI</span>
						<span className="hidden sm:inline" aria-hidden="true">
							•
						</span>
						<a
							href="https://github.com/gssriram9050/Krikbuzz-Live"
							target="_blank"
							rel="noreferrer"
							className="font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
						>
							GitHub
						</a>
					</div>
				</div>
			</footer>

			{authModalMode !== null && (
				<AuthModal
					key={authModalMode}
					initialMode={authModalMode}
					onClose={() => setAuthModalMode(null)}
					onSuccess={handleAuthSuccess}
				/>
			)}
		</div>
	);
}
