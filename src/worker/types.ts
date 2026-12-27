export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface PublicUser {
	id: string;
	email: string;
	name: string;
	role: UserRole;
	created_at: string;
}

export interface UserRow extends PublicUser {
	password_hash: string;
}

export interface MatchRow {
	id: string;
	title: string;
	team_a: string;
	team_b: string;
	status: "upcoming" | "live" | "completed";
	innings: number;
	legal_balls: number;
	runs: number;
	wickets: number;
	updated_at: string;
}

export interface MatchDto extends MatchRow {
	overs: string;
	run_rate: number;
}

export interface BallRow {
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

export interface PredictionRow {
	id: string;
	match_id: string;
	user_id: string;
	innings: number;
	over_num: number;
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

export interface ChatMessageRow {
	id: string;
	match_id: string;
	user_id: string;
	user_name: string;
	text: string;
	created_at: string;
}

export interface BallWsEvent extends BallRow {
	type: "ball";
	match?: MatchDto;
}

export interface BallCommentaryWsEvent {
	type: "ball_commentary";
	seq: number;
	commentary: string;
}

export interface ChatWsEvent {
	type: "chat";
	message: ChatMessageRow;
}

export interface LeaderboardWsEvent {
	type: "leaderboard_update";
	leaderboard: LeaderboardEntry[];
	scored_over?: ScoredOverSummary;
}

export type MatchRoomWsEvent =
	| BallWsEvent
	| BallCommentaryWsEvent
	| ChatWsEvent
	| LeaderboardWsEvent;

export interface JwtPayload {
	sub: string;
	email: string;
	name: string;
	role: UserRole;
	iat: number;
	exp: number;
}

export interface WorkerBindings {
	DB: D1Database;
	MATCH_ROOM: DurableObjectNamespace;
	AI: Ai;
	JWT_SECRET?: string;
}

export interface AppVariables {
	user: PublicUser;
}

export interface AppEnv {
	Bindings: WorkerBindings;
	Variables: AppVariables;
}
