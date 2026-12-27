import { useCallback, useEffect, useRef, useState } from "react";
import { computeRunRate, formatOvers } from "../lib/cricket";
import type {
	Ball,
	ChatMessage,
	LeaderboardEntry,
	Match,
	ScoredOverSummary,
	SocketStatus,
	WsMessage,
} from "../types";

interface UseMatchSocketResult {
	matches: Match[];
	match: Match | null;
	balls: Ball[]; // newest first
	leaderboard: LeaderboardEntry[];
	lastScoredOver: ScoredOverSummary | null;
	chatMessages: ChatMessage[];
	loading: boolean;
	error: string | null;
	socketStatus: SocketStatus;
	lastSeq: number;
	refresh: () => Promise<void>;
	ingestBall: (ball: Ball, nextMatch?: Match) => void;
	ingestChat: (message: ChatMessage) => void;
	refreshLeaderboard: () => Promise<void>;
}

function mergeBallsDescending(existingMap: Map<number, Ball>, incoming: Ball[]): Ball[] {
	for (const b of incoming) {
		existingMap.set(b.seq, b);
	}
	const sorted = Array.from(existingMap.values());
	sorted.sort((a, b) => b.seq - a.seq);
	if (sorted.length > 240) {
		sorted.length = 240;
	}
	return sorted;
}

function deriveMatchFromBalls(current: Match | null, newestBall: Ball): Match | null {
	if (!current) return null;
	if (newestBall.innings !== current.innings) {
		const legalBalls = newestBall.is_legal;
		return {
			...current,
			innings: newestBall.innings,
			legal_balls: legalBalls,
			runs: newestBall.runs,
			wickets: newestBall.is_wicket,
			overs: formatOvers(legalBalls),
			run_rate: computeRunRate(newestBall.runs, legalBalls),
			updated_at: newestBall.created_at,
		};
	}
	const legalBalls = current.legal_balls + newestBall.is_legal;
	const runs = current.runs + newestBall.runs;
	const wickets = current.wickets + newestBall.is_wicket;
	return {
		...current,
		legal_balls: legalBalls,
		runs,
		wickets,
		overs: formatOvers(legalBalls),
		run_rate: computeRunRate(runs, legalBalls),
		updated_at: newestBall.created_at,
	};
}

export function useMatchSocket(matchId: string): UseMatchSocketResult {
	const [matches, setMatches] = useState<Match[]>([]);
	const [match, setMatch] = useState<Match | null>(null);
	const [balls, setBalls] = useState<Ball[]>([]);
	const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
	const [lastScoredOver, setLastScoredOver] = useState<ScoredOverSummary | null>(null);
	const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [socketStatus, setSocketStatus] = useState<SocketStatus>("connecting");
	const [lastSeq, setLastSeq] = useState(0);

	const ballMapRef = useRef<Map<number, Ball>>(new Map());
	const chatIdsRef = useRef<Set<string>>(new Set());
	const lastSeqRef = useRef(0);
	const matchRef = useRef<Match | null>(null);

	useEffect(() => {
		matchRef.current = match;
	}, [match]);

	const ingestBall = useCallback((ball: Ball, nextMatch?: Match) => {
		const isDuplicate = ballMapRef.current.has(ball.seq);
		const prevSeq = lastSeqRef.current;

		if (isDuplicate && !nextMatch) {
			return;
		}

		const updated = mergeBallsDescending(ballMapRef.current, [ball]);
		setBalls(updated);

		if (ball.seq > lastSeqRef.current) {
			lastSeqRef.current = ball.seq;
			setLastSeq(ball.seq);
		}

		if (nextMatch) {
			matchRef.current = nextMatch;
			setMatch(nextMatch);
			setMatches((prev) => prev.map((m) => (m.id === nextMatch.id ? nextMatch : m)));
		} else if (!isDuplicate && ball.seq > prevSeq) {
			const derived = deriveMatchFromBalls(matchRef.current, ball);
			if (derived) {
				matchRef.current = derived;
				setMatch(derived);
				setMatches((prev) => prev.map((m) => (m.id === derived.id ? derived : m)));
			}
		}
	}, []);

	const ingestChat = useCallback((message: ChatMessage) => {
		if (chatIdsRef.current.has(message.id)) return;
		chatIdsRef.current.add(message.id);
		setChatMessages((prev) => {
			const next = [...prev, message];
			return next.length > 100 ? next.slice(next.length - 100) : next;
		});
	}, []);

	const refreshLeaderboard = useCallback(async () => {
		try {
			const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
			if (!res.ok) return;
			const data = (await res.json()) as { leaderboard: LeaderboardEntry[] };
			setLeaderboard(data.leaderboard);
		} catch {
			// Ignore transient errors
		}
	}, [matchId]);

	const loadInitial = useCallback(async () => {
		setError(null);
		try {
			const [matchesRes, ballsRes, lbRes, chatRes] = await Promise.all([
				fetch("/api/matches"),
				fetch(`/api/matches/${encodeURIComponent(matchId)}/balls?since=0`),
				fetch(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
				fetch(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=50`),
			]);

			if (!matchesRes.ok) {
				throw new Error(`Failed to load matches (${matchesRes.status})`);
			}
			if (!ballsRes.ok) {
				throw new Error(`Failed to load ball feed (${ballsRes.status})`);
			}

			const matchesData = (await matchesRes.json()) as { matches: Match[] };
			const ballsData = (await ballsRes.json()) as { balls: Ball[] };

			setMatches(matchesData.matches);
			const active = matchesData.matches.find((m) => m.id === matchId) ?? matchesData.matches[0] ?? null;
			matchRef.current = active;
			setMatch(active);

			const map = new Map<number, Ball>();
			let maxSeq = 0;
			for (const b of ballsData.balls) {
				map.set(b.seq, b);
				if (b.seq > maxSeq) maxSeq = b.seq;
			}
			ballMapRef.current = map;
			lastSeqRef.current = maxSeq;
			setLastSeq(maxSeq);
			setBalls(mergeBallsDescending(map, []));

			if (lbRes.ok) {
				const lbData = (await lbRes.json()) as { leaderboard: LeaderboardEntry[] };
				setLeaderboard(lbData.leaderboard);
			}
			if (chatRes.ok) {
				const chatData = (await chatRes.json()) as { messages: ChatMessage[] };
				const ids = new Set<string>();
				for (const msg of chatData.messages) ids.add(msg.id);
				chatIdsRef.current = ids;
				setChatMessages(chatData.messages);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load live match data");
		} finally {
			setLoading(false);
		}
	}, [matchId]);

	useEffect(() => {
		let cancelled = false;
		let ws: WebSocket | null = null;
		let reconnectTimer: number | null = null;
		let attempt = 0;
		let hasConnectedOnce = false;

		ballMapRef.current = new Map();
		chatIdsRef.current = new Set();
		lastSeqRef.current = 0;
		setLastSeq(0);
		setBalls([]);
		setChatMessages([]);
		setLeaderboard([]);
		setLastScoredOver(null);
		setLoading(true);

		const connect = () => {
			if (cancelled) return;
			setSocketStatus(hasConnectedOnce ? "reconnecting" : "connecting");

			const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
			const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
			ws = new WebSocket(wsUrl);

			ws.onopen = () => {
				if (cancelled) return;
				hasConnectedOnce = true;
				attempt = 0;
				setSocketStatus("live");
				setError(null);
			};

			ws.onmessage = (event) => {
				if (cancelled) return;
				try {
					const data = JSON.parse(event.data as string) as WsMessage;
					if (data.type === "ball" && typeof data.seq === "number") {
						const { type: _type, match: matchSnapshot, ...ball } = data;
						void _type;
						ingestBall(ball, matchSnapshot);
					} else if (
						data.type === "ball_commentary" &&
						typeof data.seq === "number" &&
						typeof data.commentary === "string"
					) {
						const existing = ballMapRef.current.get(data.seq);
						if (existing && existing.commentary !== data.commentary) {
							const patched: Ball = { ...existing, commentary: data.commentary };
							ballMapRef.current.set(data.seq, patched);
							setBalls((prev) =>
								prev.map((b) => (b.seq === data.seq ? patched : b)),
							);
						}
					} else if (data.type === "chat" && data.message) {
						ingestChat(data.message);
					} else if (data.type === "leaderboard_update" && Array.isArray(data.leaderboard)) {
						setLeaderboard(data.leaderboard);
						if (data.scored_over) {
							setLastScoredOver(data.scored_over);
						}
					}
				} catch {
					// Ignore malformed frame
				}
			};

			ws.onerror = () => {
				if (cancelled) return;
				setSocketStatus("reconnecting");
			};

			ws.onclose = () => {
				if (cancelled) return;
				setSocketStatus("reconnecting");
				const delayMs = Math.min(500 * 2 ** attempt, 5000);
				attempt += 1;
				reconnectTimer = window.setTimeout(connect, delayMs);
			};
		};

		void loadInitial().then(() => {
			if (!cancelled) {
				connect();
			}
		});

		return () => {
			cancelled = true;
			if (reconnectTimer !== null) {
				window.clearTimeout(reconnectTimer);
			}
			if (ws) {
				ws.onclose = null;
				ws.close();
			}
		};
	}, [matchId, loadInitial, ingestBall, ingestChat]);

	return {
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
		refresh: loadInitial,
		ingestBall,
		ingestChat,
		refreshLeaderboard,
	};
}
