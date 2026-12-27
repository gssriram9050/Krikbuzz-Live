import assert from "node:assert/strict";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
const WS_BASE_URL = BASE_URL.replace(/^http/, "ws");
const CLIENT_COUNT = Number.parseInt(process.env.CLIENT_COUNT ?? "50", 10);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function openClient(since) {
	return new Promise((resolve, reject) => {
		const ws = new WebSocket(`${WS_BASE_URL}/ws?matchId=demo&since=${since}`);
		const events = [];
		const timer = setTimeout(() => reject(new Error("WebSocket open timeout")), 10_000);
		ws.addEventListener("open", () => {
			clearTimeout(timer);
			resolve({ ws, events });
		});
		ws.addEventListener("error", (err) => {
			clearTimeout(timer);
			reject(err);
		});
		ws.addEventListener("message", (evt) => {
			try {
				const data = JSON.parse(evt.data);
				if (data.type === "ball") {
					events.push({ seq: data.seq, at: Date.now() });
				}
			} catch {
				// ignore non-JSON
			}
		});
	});
}

function percentile(sorted, p) {
	if (sorted.length === 0) return 0;
	const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
	return sorted[idx];
}

async function main() {
	// Wake demo match and capture current max seq.
	const matchesRes = await fetch(`${BASE_URL}/api/matches`);
	assert.equal(matchesRes.status, 200, "GET /api/matches failed");
	const ballsRes = await fetch(`${BASE_URL}/api/matches/demo/balls?since=0`);
	assert.equal(ballsRes.status, 200, "GET /api/matches/demo/balls failed");
	const ballsData = await ballsRes.json();
	const startSeq =
		ballsData.balls.length > 0 ? ballsData.balls[ballsData.balls.length - 1].seq : 0;

	console.log(`Opening ${CLIENT_COUNT} concurrent WebSocket clients at since=${startSeq}...`);
	const clients = await Promise.all(
		Array.from({ length: CLIENT_COUNT }, () => openClient(startSeq)),
	);

	// Allow buffer-then-flush replay handshake to finish on all sockets.
	await sleep(300);

	// Record starting timestamp and trigger an immediate ball (if ADMIN_TOKEN supplied),
	// otherwise measure spread against the first live alarm ball.
	let targetSeq = null;
	let sentAt = Date.now();
	if (ADMIN_TOKEN) {
		sentAt = Date.now();
		const simRes = await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
			method: "POST",
			headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
		});
		assert.equal(simRes.status, 201, `POST /simulate failed: ${simRes.status}`);
		const simData = await simRes.json();
		targetSeq = simData.ball.seq;
	}

	// Wait until every client receives the target ball (or first live ball > startSeq).
	const deadline = Date.now() + 8000;
	while (Date.now() < deadline) {
		if (targetSeq === null) {
			const firstSeen = clients.flatMap((c) => c.events).find((e) => e.seq > startSeq);
			if (firstSeen) {
				targetSeq = firstSeen.seq;
				sentAt = firstSeen.at;
			}
		}
		if (targetSeq !== null) {
			const gotAll = clients.every((c) => c.events.some((e) => e.seq === targetSeq));
			if (gotAll) break;
		}
		await sleep(25);
	}

	assert.ok(targetSeq !== null, "No live ball received within timeout");

	const latencies = clients.map((c) => {
		const hit = c.events.find((e) => e.seq === targetSeq);
		assert.ok(hit, `A client missed target seq=${targetSeq}`);
		return Math.max(0, hit.at - sentAt);
	});
	latencies.sort((a, b) => a - b);

	const min = latencies[0];
	const max = latencies[latencies.length - 1];
	const avg = Math.round(latencies.reduce((s, n) => s + n, 0) / latencies.length);
	const p95 = percentile(latencies, 95);

	console.log(
		`Fan-out result (${CLIENT_COUNT}/${CLIENT_COUNT} clients received seq=${targetSeq}): min=${min}ms avg=${avg}ms p95=${p95}ms max=${max}ms`,
	);
	assert.ok(max < 1000, `Expected max fan-out latency < 1000ms, got ${max}ms`);

	// Reconnect replay test on a subset of 10 clients.
	const subsetCount = Math.min(10, clients.length);
	const disconnectAtSeq = clients[0].events[clients[0].events.length - 1].seq;
	for (let i = 0; i < subsetCount; i++) {
		clients[i].ws.close();
	}

	console.log(`Disconnected ${subsetCount} clients at seq=${disconnectAtSeq}; generating missed balls...`);
	if (ADMIN_TOKEN) {
		for (let i = 0; i < 3; i++) {
			const r = await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
				method: "POST",
				headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
			});
			assert.equal(r.status, 201);
		}
	} else {
		await sleep(7000);
	}

	const reconnected = await Promise.all(
		Array.from({ length: subsetCount }, () => openClient(disconnectAtSeq)),
	);
	// Wait for replay + at least one subsequent live alarm delivery.
	await sleep(3600);

	for (let i = 0; i < reconnected.length; i++) {
		const seqs = reconnected[i].events.map((e) => e.seq);
		assert.ok(seqs.length >= 2, `Reconnected client #${i} expected >=2 balls, got ${seqs.length}`);
		assert.equal(
			seqs[0],
			disconnectAtSeq + 1,
			`Reconnected client #${i} gap: expected first seq ${disconnectAtSeq + 1}, got ${seqs[0]}`,
		);
		for (let j = 1; j < seqs.length; j++) {
			assert.equal(
				seqs[j],
				seqs[j - 1] + 1,
				`Reconnected client #${i} gap/dup: ${seqs[j - 1]} -> ${seqs[j]}`,
			);
		}
		reconnected[i].ws.close();
	}

	console.log(
		`Reconnect replay PASSED (${subsetCount}/${subsetCount} clients received seqs ${reconnected[0].events.map((e) => e.seq).join(",")} with zero gaps/duplicates)`,
	);

	for (let i = subsetCount; i < clients.length; i++) {
		clients[i].ws.close();
	}
	process.exit(0);
}

main().catch((err) => {
	console.error("LOAD_WS_FAILED:", err);
	process.exit(1);
});
