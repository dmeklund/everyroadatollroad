import type {
	Point,
	Road,
	RVU,
	Vehicle,
	ChallengeEvent,
	SimulationState,
	Intersection,
	TrafficSignal
} from './types.js';
import { getSignalPhase } from './roads.js';

const COMPLIANT_COLOR = '#8899aa';
const NON_COMPLIANT_COLOR = '#e74c3c';
const CHALLENGE_LIFETIME = 1200;
const NON_COMPLIANT_RATE = 0.08;

const MIN_FOLLOWING_DISTANCE = 25; // SVG units
const STOP_DISTANCE = 10; // SVG units — hard stop
const SIGNAL_LOOKAHEAD = 50; // SVG units — start decelerating this far from a red light

function lerp(a: Point, b: Point, t: number): Point {
	return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function segmentLength(a: Point, b: Point): number {
	return Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
}

function distance(a: Point, b: Point): number {
	return segmentLength(a, b);
}

export function computeRoadLength(points: Point[]): number {
	let total = 0;
	for (let i = 1; i < points.length; i++) {
		total += segmentLength(points[i - 1], points[i]);
	}
	return total;
}

export function positionOnRoad(road: Road, progress: number): Point {
	const targetDist = progress * road.length;
	let accumulated = 0;

	for (let i = 1; i < road.points.length; i++) {
		const seg = segmentLength(road.points[i - 1], road.points[i]);
		if (accumulated + seg >= targetDist) {
			const t = (targetDist - accumulated) / seg;
			return lerp(road.points[i - 1], road.points[i], t);
		}
		accumulated += seg;
	}

	return road.points[road.points.length - 1];
}

/** Get the tangent normal (perpendicular) at a given progress along a road */
function normalAtProgress(road: Road, progress: number): Point {
	const targetDist = progress * road.length;
	let accumulated = 0;

	for (let i = 1; i < road.points.length; i++) {
		const seg = segmentLength(road.points[i - 1], road.points[i]);
		if (accumulated + seg >= targetDist || i === road.points.length - 1) {
			const dx = road.points[i].x - road.points[i - 1].x;
			const dy = road.points[i].y - road.points[i - 1].y;
			const len = Math.sqrt(dx * dx + dy * dy);
			if (len === 0) return { x: 0, y: -1 };
			// Perpendicular: rotate tangent 90 degrees clockwise
			return { x: -dy / len, y: dx / len };
		}
		accumulated += seg;
	}

	return { x: 0, y: -1 };
}

/** Position on road with perpendicular lane offset */
export function positionOnRoadWithOffset(road: Road, progress: number, offset: number): Point {
	const center = positionOnRoad(road, progress);
	if (offset === 0) return center;
	const normal = normalAtProgress(road, progress);
	return {
		x: center.x + normal.x * offset,
		y: center.y + normal.y * offset
	};
}

/** Generate an offset polyline path for lane dividers */
export function offsetPathData(road: Road, offset: number): string {
	const count = 20; // sample points for smooth offset path
	const points: Point[] = [];
	for (let i = 0; i <= count; i++) {
		const t = i / count;
		points.push(positionOnRoadWithOffset(road, t, offset));
	}
	return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function pointsToPathData(points: Point[]): string {
	return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
}

export function createState(signals: TrafficSignal[]): SimulationState {
	return {
		vehicles: [],
		challenges: [],
		signals,
		nextVehicleId: 0,
		nextChallengeId: 0
	};
}

/** Despawn buffer as a fraction of road length — vehicles vanish this far before an intersection endpoint */
const DESPAWN_BUFFER_SVG = 15;

function getSpawnableLanes(road: Road): typeof road.lanes {
	return road.lanes.filter((lane) => {
		if (lane.direction === 'forward' && road.startIsIntersection) return false;
		if (lane.direction === 'reverse' && road.endIsIntersection) return false;
		return true;
	});
}

function spawnVehicle(id: number, road: Road): Vehicle | null {
	const lanes = getSpawnableLanes(road);
	if (lanes.length === 0) return null;

	const lane = lanes[Math.floor(Math.random() * lanes.length)];
	const isForward = lane.direction === 'forward';
	const baseSpeed = 0.00015 + Math.random() * 0.0002;
	const hasOBU = Math.random() > NON_COMPLIANT_RATE;
	const color = hasOBU ? COMPLIANT_COLOR : NON_COMPLIANT_COLOR;
	const progress = isForward ? 0 : 1;
	return {
		id,
		roadId: road.id,
		laneIndex: lane.index,
		progress,
		baseSpeed,
		speed: baseSpeed,
		position: positionOnRoadWithOffset(road, progress, lane.offset),
		color,
		hasOBU
	};
}

/** Build a lookup: for each road, which intersections does it pass through and at what progress? */
export interface IntersectionLookup {
	roadId: string;
	progress: number;
	signal: TrafficSignal;
}

function buildIntersectionLookups(
	intersections: Intersection[],
	signals: TrafficSignal[]
): Map<string, IntersectionLookup[]> {
	const signalMap = new Map(signals.map((s) => [s.intersectionId, s]));
	const result = new Map<string, IntersectionLookup[]>();

	for (const int of intersections) {
		const signal = signalMap.get(int.id);
		if (!signal) continue;

		for (const member of int.roads) {
			const list = result.get(member.roadId) ?? [];
			list.push({
				roadId: member.roadId,
				progress: member.progress,
				signal
			});
			result.set(member.roadId, list);
		}
	}

	return result;
}

export function tick(
	state: SimulationState,
	roads: Road[],
	rvus: RVU[],
	intersections: Intersection[],
	now: number,
	dt: number
): SimulationState {
	const roadMap = new Map(roads.map((r) => [r.id, r]));

	// Advance signal cycles
	const signals = state.signals.map((s) => ({
		...s,
		cycleProgress: (s.cycleProgress + dt) % s.cycleDuration
	}));

	const intLookups = buildIntersectionLookups(intersections, signals);

	let nextChallengeId = state.nextChallengeId;
	const existingChallenges = new Set(
		state.challenges.map((c) => `${c.rvuId}:${c.vehicleId}`)
	);
	const newChallenges: ChallengeEvent[] = [];

	// Group vehicles by road+lane
	const laneGroups = new Map<string, Vehicle[]>();
	for (const v of state.vehicles) {
		const key = `${v.roadId}:${v.laneIndex}`;
		const group = laneGroups.get(key) ?? [];
		group.push(v);
		laneGroups.set(key, group);
	}

	const updatedVehicles: Vehicle[] = [];

	for (const [key, laneVehicles] of laneGroups) {
		const [roadId, laneIdxStr] = key.split(':');
		const laneIdx = parseInt(laneIdxStr);
		const road = roadMap.get(roadId);
		if (!road) continue;

		const lane = road.lanes[laneIdx];
		if (!lane) continue;
		const isForward = lane.direction === 'forward';

		// Sort so the leader (furthest along in travel direction) is first
		laneVehicles.sort((a, b) =>
			isForward ? b.progress - a.progress : a.progress - b.progress
		);

		const roadIntLookups = intLookups.get(roadId) ?? [];

		for (let i = 0; i < laneVehicles.length; i++) {
			const v = laneVehicles[i];
			let maxSpeed = v.baseSpeed;

			// Following distance: check vehicle ahead (lower index = further ahead)
			if (i > 0) {
				const ahead = laneVehicles[i - 1];
				const dist = Math.abs(ahead.progress - v.progress) * road.length;
				if (dist < STOP_DISTANCE) {
					maxSpeed = 0;
				} else if (dist < MIN_FOLLOWING_DISTANCE) {
					maxSpeed = Math.min(maxSpeed, ahead.speed * (dist / MIN_FOLLOWING_DISTANCE));
				}
			}

			// Stoplight constraint: check intersections ahead
			for (const lookup of roadIntLookups) {
				const phase = getSignalPhase(lookup.signal, roadId);
				if (phase === 'green') continue;

				const distToInt = isForward
					? (lookup.progress - v.progress) * road.length
					: (v.progress - lookup.progress) * road.length;

				// Only care about intersections ahead of us
				if (distToInt <= 0 || distToInt > SIGNAL_LOOKAHEAD) continue;

				if (distToInt < STOP_DISTANCE) {
					maxSpeed = 0;
				} else {
					const decel = v.baseSpeed * (distToInt / SIGNAL_LOOKAHEAD);
					maxSpeed = Math.min(maxSpeed, decel);
				}
			}

			const speed = Math.max(0, Math.min(v.baseSpeed, maxSpeed));
			const progressDelta = isForward ? speed * dt : -(speed * dt);
			const newProgress = v.progress + progressDelta;

			// Remove if past the despawn boundary
			const despawnBuffer = DESPAWN_BUFFER_SVG / road.length;
			const forwardLimit = road.endIsIntersection ? 1 - despawnBuffer : 1;
			const reverseLimit = road.startIsIntersection ? despawnBuffer : 0;
			if (isForward && newProgress > forwardLimit) continue;
			if (!isForward && newProgress < reverseLimit) continue;

			const updated: Vehicle = {
				...v,
				speed,
				progress: newProgress,
				position: positionOnRoadWithOffset(road, newProgress, lane.offset)
			};
			updatedVehicles.push(updated);
		}
	}

	// RVU challenge-response
	for (const rvu of rvus) {
		for (const v of updatedVehicles) {
			if (v.roadId !== rvu.roadId) continue;
			const key = `${rvu.id}:${v.id}`;
			if (existingChallenges.has(key)) continue;

			if (distance(v.position, rvu.coords) <= rvu.range) {
				newChallenges.push({
					id: nextChallengeId++,
					rvuId: rvu.id,
					vehicleId: v.id,
					position: { ...v.position },
					compliant: v.hasOBU,
					createdAt: now
				});
				existingChallenges.add(key);
			}
		}
	}

	const challenges = [...state.challenges, ...newChallenges].filter(
		(c) => now - c.createdAt < CHALLENGE_LIFETIME
	);

	// Spawn new vehicles
	let nextVehicleId = state.nextVehicleId;
	for (const road of roads) {
		const onRoad = updatedVehicles.filter((v) => v.roadId === road.id);
		const maxVehicles = road.lanes.length * 3;
		if (onRoad.length < maxVehicles && Math.random() < 0.03) {
			const spawned = spawnVehicle(nextVehicleId, road);
			if (spawned) {
				updatedVehicles.push(spawned);
				nextVehicleId++;
			}
		}
	}

	return {
		vehicles: updatedVehicles,
		challenges,
		signals,
		nextVehicleId,
		nextChallengeId
	};
}
