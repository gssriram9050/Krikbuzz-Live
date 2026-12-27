interface IconProps {
	className?: string;
}

export function BatIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<path
				d="M10.8 2.2L13.8 5.2L7.4 11.6L4.4 8.6L10.8 2.2Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
			<path
				d="M5.6 10.4L2.5 13.5"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function BallIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M4.6 4.4C6.6 6.7 9.4 9.3 11.4 11.6"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinecap="round"
				strokeDasharray="1.5 1.8"
			/>
		</svg>
	);
}

export function LockIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<rect
				x="3.2"
				y="7.2"
				width="9.6"
				height="6.3"
				rx="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M5.4 7.2V5.3C5.4 3.85 6.55 2.7 8 2.7C9.45 2.7 10.6 3.85 10.6 5.3V7.2"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function SparkleIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<path
				d="M8 2L9.4 6.2L13.5 7.5L9.4 8.8L8 13L6.6 8.8L2.5 7.5L6.6 6.2L8 2Z"
				stroke="currentColor"
				strokeWidth="1.35"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function SqlIcon({ className = "h-3 w-3" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<ellipse cx="8" cy="4.2" rx="4.8" ry="1.8" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M3.2 4.2V11.8C3.2 12.8 5.35 13.6 8 13.6C10.65 13.6 12.8 12.8 12.8 11.8V4.2"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M3.2 8C3.2 9 5.35 9.8 8 9.8C10.65 9.8 12.8 9 12.8 8"
				stroke="currentColor"
				strokeWidth="1.3"
			/>
		</svg>
	);
}

export function TrophyIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<path
				d="M5 2.8H11V6.5C11 8.2 9.65 9.5 8 9.5C6.35 9.5 5 8.2 5 6.5V2.8Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
			<path
				d="M5 4H3.2C2.8 4 2.5 4.35 2.5 4.75V5.5C2.5 6.6 3.4 7.4 4.5 7.4H5.1M11 4H12.8C13.2 4 13.5 4.35 13.5 4.75V5.5C13.5 6.6 12.6 7.4 11.5 7.4H10.9"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinecap="round"
			/>
			<path
				d="M8 9.5V12.5M5.5 13.2H10.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function MedalIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<path
				d="M5.2 2.4L7.1 6.2M10.8 2.4L8.9 6.2"
				stroke="currentColor"
				strokeWidth="1.35"
				strokeLinecap="round"
			/>
			<circle cx="8" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.4" />
		</svg>
	);
}

export function UserIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<circle cx="8" cy="5.2" r="2.6" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M3.2 13.3C3.7 10.9 5.6 9.5 8 9.5C10.4 9.5 12.3 10.9 12.8 13.3"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function LogoutIcon({ className = "h-3.5 w-3.5" }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
			<path
				d="M6 2.8H4C3.35 2.8 2.8 3.35 2.8 4V12C2.8 12.65 3.35 13.2 4 13.2H6"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M10.5 5.3L13.2 8L10.5 10.7M6.2 8H13"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
