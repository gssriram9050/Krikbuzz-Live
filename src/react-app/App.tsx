import { useEffect, useState } from "react";
import { AskPanel } from "./components/AskPanel";
import { AuthModal } from "./components/AuthModal";
import { BallFeed } from "./components/BallFeed";
import { ChatPanel } from "./components/ChatPanel";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { PredictionsPanel } from "./components/PredictionsPanel";
import { Scoreboard } from "./components/Scoreboard";
import { useMatchSocket } from "./hooks/useMatchSocket";
import type { AuthState, Ball, Match } from "./types";

const AUTH_STORAGE_KEY = "krikbuzz_auth";
const DEFAULT_MATCH_ID = "demo";

type MobileTab = "feed" | "predict" | "chat" | "leaderboard" | "ask";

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

export default function App() {
	const [matchId, setMatchId] = useState(DEFAULT_MATCH_ID);
	const [mobileTab, setMobileTab] = useState<MobileTab>("feed");
	const [auth, setAuth] = useState<AuthState | null>(() => readStoredAuth());
	const [authModalOpen, setAuthModalOpen] = useState(false);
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
		lastSeq,
		refresh,
		ingestBall,
		ingestChat,
		refreshLeaderboard,
	} = useMatchSocket(matchId);

	useEffect(() => {
		if (!auth?.token) return;
		let cancelled = false;
		fetch("/api/auth/me", {
			headers: { Authorization: `Bearer ${auth.token}` },
		})
			.then(async (res) => {
				if (cancelled) return;
				if (res.status === 401) {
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

	return (
		<div className="min-h-screen bg-slate-950 text-slate-100">
			<header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
				<div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
					<div className="flex min-w-0 items-center gap-2.5">
						<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-sm font-black text-slate-950">
							KB
						</div>
						<div className="min-w-0">
							<h1 className="truncate text-base font-extrabold tracking-tight text-white">
								Krikbuzz Live
							</h1>
							<p className="hidden text-[11px] text-slate-400 sm:block">
								Real-time ball-by-ball • Seq #{lastSeq}
							</p>
						</div>
					</div>

					<div className="flex items-center gap-2">
						{auth?.user.role === "admin" && (
							<button
								type="button"
								onClick={handleSimulate}
								disabled={simulating}
								className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-inset ring-amber-400/35 transition hover:bg-amber-500/25 disabled:opacity-60"
							>
								{simulating ? "Bowling..." : "Next Ball"}
							</button>
						)}

						{auth ? (
							<div className="flex items-center gap-2">
								<span className="hidden max-w-[120px] truncate text-xs font-medium text-slate-300 sm:inline">
									{auth.user.name}
									{auth.user.role === "admin" && (
										<span className="ml-1 rounded bg-amber-500/20 px-1 py-0.5 text-[10px] text-amber-300">
											admin
										</span>
									)}
								</span>
								<button
									type="button"
									onClick={handleLogout}
									className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
								>
									Log out
								</button>
							</div>
						) : (
							<button
								type="button"
								onClick={() => setAuthModalOpen(true)}
								className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
							>
								Sign in
							</button>
						)}
					</div>
				</div>
			</header>

			<main className="mx-auto max-w-6xl space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-6">
				{matches.length > 1 && (
					<nav aria-label="Select match" className="flex gap-2 overflow-x-auto pb-1">
						{matches.map((m) => (
							<button
								key={m.id}
								type="button"
								onClick={() => setMatchId(m.id)}
								className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
									m.id === matchId
										? "bg-emerald-500 text-slate-950"
										: "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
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
						className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
					>
						<span>{actionError ?? error}</span>
						<button
							type="button"
							onClick={() => {
								setActionError(null);
								void refresh();
							}}
							className="shrink-0 rounded-md bg-rose-500/20 px-2.5 py-1 font-semibold hover:bg-rose-500/30"
						>
							Retry
						</button>
					</div>
				)}

				<Scoreboard match={match} balls={balls} socketStatus={socketStatus} loading={loading} />

				{/* Mobile section switcher */}
				<div role="tablist" aria-label="Match sections" className="grid grid-cols-5 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1 lg:hidden">
					{(
						[
							["feed", "Feed"],
							["predict", "Predict"],
							["chat", "Chat"],
							["leaderboard", "Top"],
							["ask", "Ask AI"],
						] as const
					).map(([id, label]) => (
						<button
							key={id}
							type="button"
							role="tab"
							aria-selected={mobileTab === id}
							onClick={() => setMobileTab(id)}
							className={`rounded-lg py-1.5 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
								mobileTab === id
									? "bg-emerald-500 text-slate-950"
									: "text-slate-400 hover:text-slate-200"
							}`}
						>
							{label}
						</button>
					))}
				</div>

				<div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
					<div className={`lg:col-span-7 ${mobileTab === "feed" ? "block" : "hidden lg:block"}`}>
						<BallFeed balls={balls} loading={loading} />
					</div>

					<div className="space-y-4 lg:col-span-5">
						<div className={mobileTab === "ask" ? "block" : "hidden lg:block"}>
							<AskPanel matchId={matchId} />
						</div>
						<div className={mobileTab === "predict" ? "block" : "hidden lg:block"}>
							<PredictionsPanel
								match={match}
								auth={auth}
								lastScoredOver={lastScoredOver}
								onRequireAuth={() => setAuthModalOpen(true)}
								onPredicted={() => void refreshLeaderboard()}
							/>
						</div>
						<div className={mobileTab === "chat" ? "block" : "hidden lg:block"}>
							<ChatPanel
								matchId={matchId}
								messages={chatMessages}
								auth={auth}
								onRequireAuth={() => setAuthModalOpen(true)}
								onSent={ingestChat}
							/>
						</div>
						<div className={mobileTab === "leaderboard" ? "block" : "hidden lg:block"}>
							<LeaderboardPanel
								leaderboard={leaderboard}
								lastScoredOver={lastScoredOver}
								currentUserId={auth?.user.id}
							/>
						</div>
					</div>
				</div>
			</main>

			<AuthModal
				open={authModalOpen}
				onClose={() => setAuthModalOpen(false)}
				onSuccess={handleAuthSuccess}
			/>
		</div>
	);
}
