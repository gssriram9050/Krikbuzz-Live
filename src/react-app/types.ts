export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface AuthUser {
	id: string;
	email: string;
	name: string;
	role: UserRole;
	created_at: string;
}

export interface AuthState {
	token: string;
	user: AuthUser;
}

export interface Match {
	id: string;
	title: string;
	team_a: string;
	team_b: string;
	status: "upcoming" | "live" | "completed";
	innings: number;
	legal_balls: number;
	runs: number;
	wickets: number;
	overs: string;
	run_rate: number;
	updated_at: string;
}

export interface Ball {
	id: string;
	match_id: string;
	seq: number;
	innings: number;
	over_num: number;
	ball_in_over: number;
	batter: string;
	bowler: string;
	runs: number;
	extra_type: string | null;
	is_legal: number;
	is_wicket: number;
	commentary: string | null;
	created_at: string;
}

export interface Prediction {
	id: string;
	match_id: string;
	user_id: string;
	innings: number;
	over_num: number;
	over: number;
	bucket: PredictionBucket;
	points: number | null;
	created_at: string;
}

export interface LeaderboardEntry {
	rank: number;
	user_id: string;
	name: string;
	points: number;
	predictions_count: number;
	exact_hits: number;
}

export interface ScoredOverSummary {
	innings: number;
	over: number;
	runs: number;
	bucket: PredictionBucket;
	updated_count: number;
}

export interface ChatMessage {
	id: string;
	match_id: string;
	user_id: string;
	user_name: string;
	text: string;
	created_at: string;
}

export interface BallWsMessage extends Ball {
	type: "ball";
	match?: Match;
}

export interface BallCommentaryWsMessage {
	type: "ball_commentary";
	seq: number;
	commentary: string;
}

export interface ChatWsMessage {
	type: "chat";
	message: ChatMessage;
}

export interface LeaderboardWsMessage {
	type: "leaderboard_update";
	leaderboard: LeaderboardEntry[];
	scored_over?: ScoredOverSummary;
}

export type WsMessage =
	| BallWsMessage
	| BallCommentaryWsMessage
	| ChatWsMessage
	| LeaderboardWsMessage;

export type SocketStatus = "connecting" | "live" | "reconnecting" | "offline";
