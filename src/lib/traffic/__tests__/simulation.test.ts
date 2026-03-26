import { describe, it, expect } from 'vitest';
import {
	computeRoadLength,
	positionOnRoad,
	positionOnRoadWithOffset,
	pointsToPathData,
	offsetPathData,
	createState,
	tick
} from '../simulation.js';
import type { Road, Vehicle, RVU, Intersection, TrafficSignal } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoad(overrides: Partial<Road> & { points: Road['points'] }): Road {
	const points = overrides.points;
	return {
		id: overrides.id ?? 'test-road',
		points,
		length: computeRoadLength(points),
		lanes: overrides.lanes ?? [
			{ index: 0, direction: 'forward', offset: -2.5 },
			{ index: 1, direction: 'reverse', offset: 2.5 }
		],
		startIsIntersection: overrides.startIsIntersection ?? false,
		endIsIntersection: overrides.endIsIntersection ?? false
	};
}

/** A simple horizontal road from (0,0) to (100,0) */
function horizontalRoad(id = 'hroad'): Road {
	return makeRoad({
		id,
		points: [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 }
		]
	});
}

/** A simple vertical road from (0,0) to (0,100) */
function verticalRoad(id = 'vroad'): Road {
	return makeRoad({
		id,
		points: [
			{ x: 0, y: 0 },
			{ x: 0, y: 100 }
		]
	});
}

function makeVehicle(overrides: Partial<Vehicle>): Vehicle {
	return {
		id: 0,
		roadId: 'test-road',
		laneIndex: 0,
		progress: 0,
		baseSpeed: 0.0003,
		speed: 0.0003,
		position: { x: 0, y: 0 },
		color: '#3498db',
		hasOBU: true,
		...overrides
	};
}

function makeSignal(overrides: Partial<TrafficSignal>): TrafficSignal {
	return {
		intersectionId: 'int-0',
		greenDuration: 4000,
		yellowDuration: 1000,
		roadOrder: ['road-a', 'road-b'],
		cycleDuration: 10000,
		cycleProgress: 0,
		...overrides
	};
}

// ---------------------------------------------------------------------------
// computeRoadLength
// ---------------------------------------------------------------------------

describe('computeRoadLength', () => {
	it('computes length of a horizontal segment', () => {
		expect(computeRoadLength([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toBe(100);
	});

	it('computes length of a diagonal segment', () => {
		const len = computeRoadLength([{ x: 0, y: 0 }, { x: 3, y: 4 }]);
		expect(len).toBe(5);
	});

	it('sums multiple segments', () => {
		const len = computeRoadLength([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 50 }
		]);
		expect(len).toBe(150);
	});

	it('returns 0 for a single point', () => {
		expect(computeRoadLength([{ x: 5, y: 5 }])).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// positionOnRoad
// ---------------------------------------------------------------------------

describe('positionOnRoad', () => {
	it('returns the start point at progress 0', () => {
		const road = horizontalRoad();
		const pos = positionOnRoad(road, 0);
		expect(pos.x).toBeCloseTo(0);
		expect(pos.y).toBeCloseTo(0);
	});

	it('returns the end point at progress 1', () => {
		const road = horizontalRoad();
		const pos = positionOnRoad(road, 1);
		expect(pos.x).toBeCloseTo(100);
		expect(pos.y).toBeCloseTo(0);
	});

	it('returns midpoint at progress 0.5', () => {
		const road = horizontalRoad();
		const pos = positionOnRoad(road, 0.5);
		expect(pos.x).toBeCloseTo(50);
		expect(pos.y).toBeCloseTo(0);
	});

	it('interpolates correctly on a multi-segment road', () => {
		const road = makeRoad({
			points: [
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100, y: 100 }
			]
		});
		// Total length = 200. At progress 0.75 => 150 units in => 50 units into 2nd segment
		const pos = positionOnRoad(road, 0.75);
		expect(pos.x).toBeCloseTo(100);
		expect(pos.y).toBeCloseTo(50);
	});
});

// ---------------------------------------------------------------------------
// positionOnRoadWithOffset
// ---------------------------------------------------------------------------

describe('positionOnRoadWithOffset', () => {
	it('returns centerline position when offset is 0', () => {
		const road = horizontalRoad();
		const pos = positionOnRoadWithOffset(road, 0.5, 0);
		expect(pos.x).toBeCloseTo(50);
		expect(pos.y).toBeCloseTo(0);
	});

	it('offsets perpendicular to a horizontal road', () => {
		const road = horizontalRoad();
		// For a left-to-right road, the perpendicular (clockwise rotation) points downward (+y)
		const pos = positionOnRoadWithOffset(road, 0.5, 5);
		expect(pos.x).toBeCloseTo(50);
		expect(pos.y).toBeCloseTo(5);
	});

	it('offsets perpendicular to a vertical road', () => {
		const road = verticalRoad();
		// For a top-to-bottom road (tangent = (0,1)), clockwise perpendicular = (-1, 0)
		// So positive offset goes left (negative x)
		const pos = positionOnRoadWithOffset(road, 0.5, 5);
		expect(pos.x).toBeCloseTo(-5);
		expect(pos.y).toBeCloseTo(50);
	});

	it('negative offset goes the other direction', () => {
		const road = horizontalRoad();
		const pos = positionOnRoadWithOffset(road, 0.5, -5);
		expect(pos.x).toBeCloseTo(50);
		expect(pos.y).toBeCloseTo(-5);
	});
});

// ---------------------------------------------------------------------------
// pointsToPathData
// ---------------------------------------------------------------------------

describe('pointsToPathData', () => {
	it('generates SVG path data', () => {
		const d = pointsToPathData([
			{ x: 10, y: 20 },
			{ x: 30, y: 40 }
		]);
		expect(d).toBe('M10,20 L30,40');
	});
});

// ---------------------------------------------------------------------------
// offsetPathData
// ---------------------------------------------------------------------------

describe('offsetPathData', () => {
	it('generates a path string with M and L commands', () => {
		const road = horizontalRoad();
		const d = offsetPathData(road, 0);
		expect(d).toMatch(/^M/);
		expect(d).toContain('L');
	});

	it('generates 21 points (20 segments + start)', () => {
		const road = horizontalRoad();
		const d = offsetPathData(road, 0);
		// Count M and L commands
		const commands = d.match(/[ML]/g);
		expect(commands).toHaveLength(21);
	});
});

// ---------------------------------------------------------------------------
// createState
// ---------------------------------------------------------------------------

describe('createState', () => {
	it('initializes empty state with provided signals', () => {
		const signal = makeSignal({});
		const state = createState([signal]);
		expect(state.vehicles).toEqual([]);
		expect(state.challenges).toEqual([]);
		expect(state.signals).toHaveLength(1);
		expect(state.nextVehicleId).toBe(0);
		expect(state.nextChallengeId).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// tick — vehicle movement
// ---------------------------------------------------------------------------

describe('tick — vehicle movement', () => {
	it('advances a forward vehicle along the road', () => {
		const road = horizontalRoad('r1');
		const v = makeVehicle({ id: 0, roadId: 'r1', laneIndex: 0, progress: 0.1, baseSpeed: 0.0003, speed: 0.0003 });
		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [], [], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0);
		expect(moved).toBeDefined();
		expect(moved!.progress).toBeGreaterThan(0.1);
	});

	it('advances a reverse vehicle in the opposite direction', () => {
		const road = horizontalRoad('r1');
		const v = makeVehicle({
			id: 0,
			roadId: 'r1',
			laneIndex: 1, // reverse lane
			progress: 0.9,
			baseSpeed: 0.0003,
			speed: 0.0003
		});
		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [], [], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0);
		expect(moved).toBeDefined();
		expect(moved!.progress).toBeLessThan(0.9);
	});

	it('removes a forward vehicle that passes progress 1', () => {
		const road = horizontalRoad('r1');
		const v = makeVehicle({ id: 0, roadId: 'r1', laneIndex: 0, progress: 0.999, baseSpeed: 0.001, speed: 0.001 });
		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [], [], 1000, 100);
		expect(result.vehicles.find((ve) => ve.id === 0)).toBeUndefined();
	});

	it('removes a reverse vehicle that passes progress 0', () => {
		const road = horizontalRoad('r1');
		const v = makeVehicle({ id: 0, roadId: 'r1', laneIndex: 1, progress: 0.001, baseSpeed: 0.001, speed: 0.001 });
		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [], [], 1000, 100);
		expect(result.vehicles.find((ve) => ve.id === 0)).toBeUndefined();
	});

	it('updates vehicle position based on progress', () => {
		const road = horizontalRoad('r1');
		const v = makeVehicle({ id: 0, roadId: 'r1', laneIndex: 0, progress: 0.0, baseSpeed: 0.005, speed: 0.005 });
		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [], [], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0)!;
		// Progress should be 0.5, position on lane 0 (offset -2.5) of horizontal road
		expect(moved.progress).toBeCloseTo(0.5);
		expect(moved.position.x).toBeCloseTo(50);
		expect(moved.position.y).toBeCloseTo(-2.5); // lane offset
	});
});

// ---------------------------------------------------------------------------
// tick — following distance
// ---------------------------------------------------------------------------

describe('tick — following distance', () => {
	it('slows a vehicle approaching one ahead in the same lane', () => {
		const road = horizontalRoad('r1');
		// Two vehicles in lane 0, close together. Road length = 100.
		// Leader at 0.5 (50 units), follower at 0.35 (35 units). Gap = 15 < MIN_FOLLOWING(25)
		const leader = makeVehicle({ id: 1, roadId: 'r1', laneIndex: 0, progress: 0.50, baseSpeed: 0.0001, speed: 0.0001 });
		const follower = makeVehicle({ id: 2, roadId: 'r1', laneIndex: 0, progress: 0.35, baseSpeed: 0.0003, speed: 0.0003 });

		const state = createState([]);
		state.vehicles = [leader, follower];
		state.nextVehicleId = 3;

		const result = tick(state, [road], [], [], 1000, 100);
		const movedFollower = result.vehicles.find((v) => v.id === 2)!;
		// Follower speed should be less than its baseSpeed
		expect(movedFollower.speed).toBeLessThan(0.0003);
	});

	it('hard-stops a vehicle within STOP_DISTANCE of the one ahead', () => {
		const road = horizontalRoad('r1');
		// Gap = 5 units < STOP_DISTANCE(10)
		const leader = makeVehicle({ id: 1, roadId: 'r1', laneIndex: 0, progress: 0.50, baseSpeed: 0.0001, speed: 0.0001 });
		const follower = makeVehicle({ id: 2, roadId: 'r1', laneIndex: 0, progress: 0.45, baseSpeed: 0.0003, speed: 0.0003 });

		const state = createState([]);
		state.vehicles = [leader, follower];
		state.nextVehicleId = 3;

		const result = tick(state, [road], [], [], 1000, 100);
		const movedFollower = result.vehicles.find((v) => v.id === 2)!;
		expect(movedFollower.speed).toBe(0);
	});

	it('does not affect vehicles in different lanes', () => {
		const road = horizontalRoad('r1');
		// Same progress but different lanes — should not interact
		const v0 = makeVehicle({ id: 1, roadId: 'r1', laneIndex: 0, progress: 0.50, baseSpeed: 0.0001, speed: 0.0001 });
		const v1 = makeVehicle({ id: 2, roadId: 'r1', laneIndex: 1, progress: 0.48, baseSpeed: 0.0003, speed: 0.0003 });

		const state = createState([]);
		state.vehicles = [v0, v1];
		state.nextVehicleId = 3;

		const result = tick(state, [road], [], [], 1000, 100);
		const moved = result.vehicles.find((v) => v.id === 2)!;
		// v1 is in a different lane, should move at full speed (or very close)
		expect(moved.speed).toBeCloseTo(0.0003);
	});
});

// ---------------------------------------------------------------------------
// tick — traffic signals
// ---------------------------------------------------------------------------

describe('tick — traffic signals', () => {
	function setupSignalScenario(cycleProgress: number) {
		// Two roads crossing at (50, 50)
		const roadA = makeRoad({
			id: 'road-a',
			points: [{ x: 0, y: 50 }, { x: 50, y: 50 }, { x: 100, y: 50 }]
		});
		const roadB = makeRoad({
			id: 'road-b',
			points: [{ x: 50, y: 0 }, { x: 50, y: 50 }, { x: 50, y: 100 }]
		});
		const roads = [roadA, roadB];

		const intersection: Intersection = {
			id: 'int-0',
			position: { x: 50, y: 50 },
			roads: [
				{ roadId: 'road-a', pointIndex: 1, progress: 0.5 },
				{ roadId: 'road-b', pointIndex: 1, progress: 0.5 }
			]
		};

		// cycleProgress=0 => road-a is green, road-b is red
		const signal = makeSignal({
			intersectionId: 'int-0',
			roadOrder: ['road-a', 'road-b'],
			cycleProgress
		});

		return { roads, intersection, signal };
	}

	it('allows vehicles through a green signal', () => {
		const { roads, intersection, signal } = setupSignalScenario(0); // road-a green
		const v = makeVehicle({
			id: 0, roadId: 'road-a', laneIndex: 0,
			progress: 0.35, baseSpeed: 0.0003, speed: 0.0003
		});

		const state = createState([signal]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, roads, [], [intersection], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0)!;
		expect(moved.speed).toBeCloseTo(0.0003);
	});

	it('stops vehicles approaching a red signal', () => {
		const { roads, intersection, signal } = setupSignalScenario(0); // road-b is red
		// Vehicle on road-b, approaching intersection at progress 0.5
		// Vehicle at progress 0.45 => 5 units away on a 100-length road => within STOP_DISTANCE
		const v = makeVehicle({
			id: 0, roadId: 'road-b', laneIndex: 0,
			progress: 0.45, baseSpeed: 0.0003, speed: 0.0003
		});

		const state = createState([signal]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, roads, [], [intersection], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0)!;
		expect(moved.speed).toBe(0);
	});

	it('decelerates vehicles approaching a red signal within lookahead', () => {
		const { roads, intersection, signal } = setupSignalScenario(0); // road-b is red
		// Vehicle at progress 0.2 => 30 units from intersection at 0.5 => within SIGNAL_LOOKAHEAD(50)
		const v = makeVehicle({
			id: 0, roadId: 'road-b', laneIndex: 0,
			progress: 0.20, baseSpeed: 0.0003, speed: 0.0003
		});

		const state = createState([signal]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, roads, [], [intersection], 1000, 100);
		const moved = result.vehicles.find((ve) => ve.id === 0)!;
		expect(moved.speed).toBeLessThan(0.0003);
		expect(moved.speed).toBeGreaterThan(0);
	});

	it('advances signal cycle progress each tick', () => {
		const signal = makeSignal({ cycleProgress: 100 });
		const state = createState([signal]);
		state.nextVehicleId = 1;

		const result = tick(state, [], [], [], 1000, 200);
		expect(result.signals[0].cycleProgress).toBeCloseTo(300);
	});

	it('wraps signal cycle progress around cycleDuration', () => {
		const signal = makeSignal({ cycleProgress: 9950, cycleDuration: 10000 });
		const state = createState([signal]);
		state.nextVehicleId = 1;

		const result = tick(state, [], [], [], 1000, 100);
		expect(result.signals[0].cycleProgress).toBeCloseTo(50);
	});
});

// ---------------------------------------------------------------------------
// tick — RVU challenge-response
// ---------------------------------------------------------------------------

describe('tick — RVU challenge-response', () => {
	it('creates a compliant challenge when OBU vehicle passes RVU', () => {
		const road = horizontalRoad('r1');
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		// Vehicle close to RVU (within range 30 of coords (50,0))
		const v = makeVehicle({
			id: 0, roadId: 'r1', laneIndex: 0, progress: 0.48,
			baseSpeed: 0.0001, speed: 0.0001, hasOBU: true
		});

		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [rvu], [], 1000, 16);
		expect(result.challenges.length).toBeGreaterThanOrEqual(1);
		const challenge = result.challenges.find((c) => c.vehicleId === 0);
		expect(challenge).toBeDefined();
		expect(challenge!.compliant).toBe(true);
	});

	it('creates a non-compliant challenge when non-OBU vehicle passes RVU', () => {
		const road = horizontalRoad('r1');
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		const v = makeVehicle({
			id: 0, roadId: 'r1', laneIndex: 0, progress: 0.48,
			baseSpeed: 0.0001, speed: 0.0001, hasOBU: false
		});

		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road], [rvu], [], 1000, 16);
		const challenge = result.challenges.find((c) => c.vehicleId === 0);
		expect(challenge).toBeDefined();
		expect(challenge!.compliant).toBe(false);
	});

	it('does not duplicate challenges for the same vehicle-RVU pair', () => {
		const road = horizontalRoad('r1');
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		const v = makeVehicle({
			id: 0, roadId: 'r1', laneIndex: 0, progress: 0.49,
			baseSpeed: 0.00001, speed: 0.00001, hasOBU: true
		});

		let state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		// Tick twice — vehicle stays in range
		state = tick(state, [road], [rvu], [], 1000, 16);
		const countAfterFirst = state.challenges.filter((c) => c.vehicleId === 0 && c.rvuId === 'rvu-1').length;
		state = tick(state, [road], [rvu], [], 1016, 16);
		const countAfterSecond = state.challenges.filter((c) => c.vehicleId === 0 && c.rvuId === 'rvu-1').length;

		expect(countAfterFirst).toBe(1);
		expect(countAfterSecond).toBe(1);
	});

	it('expires challenges after CHALLENGE_LIFETIME', () => {
		const road = horizontalRoad('r1');
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		const v = makeVehicle({
			id: 0, roadId: 'r1', laneIndex: 0, progress: 0.49,
			baseSpeed: 0.00001, speed: 0.00001, hasOBU: true
		});

		let state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		state = tick(state, [road], [rvu], [], 1000, 16);
		expect(state.challenges.length).toBe(1);

		// Advance time past the lifetime (1200ms)
		state = tick(state, [road], [rvu], [], 3000, 16);
		expect(state.challenges.length).toBe(0);
	});

	it('does not challenge vehicles on a different road', () => {
		const road1 = horizontalRoad('r1');
		const road2 = makeRoad({ id: 'r2', points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] });
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		// Vehicle on road2 but near RVU coords
		const v = makeVehicle({
			id: 0, roadId: 'r2', laneIndex: 0, progress: 0.5,
			baseSpeed: 0.0001, speed: 0.0001, hasOBU: true
		});

		const state = createState([]);
		state.vehicles = [v];
		state.nextVehicleId = 1;

		const result = tick(state, [road1, road2], [rvu], [], 1000, 16);
		expect(result.challenges.length).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// tick — ID management
// ---------------------------------------------------------------------------

describe('tick — ID management', () => {
	it('increments nextVehicleId when spawning', () => {
		// Run many ticks with low vehicle count to trigger spawns
		const road = horizontalRoad('r1');
		let state = createState([]);
		let maxId = 0;

		for (let i = 0; i < 500; i++) {
			state = tick(state, [road], [], [], i * 16, 16);
			if (state.nextVehicleId > maxId) maxId = state.nextVehicleId;
		}

		// Should have spawned at least a few vehicles
		expect(maxId).toBeGreaterThan(0);
		// All vehicle IDs should be unique
		const ids = state.vehicles.map((v) => v.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('increments nextChallengeId for each new challenge', () => {
		const road = horizontalRoad('r1');
		const rvu: RVU = { id: 'rvu-1', roadId: 'r1', position: 0.5, coords: { x: 50, y: 0 }, range: 30 };
		const v1 = makeVehicle({ id: 0, roadId: 'r1', laneIndex: 0, progress: 0.49, baseSpeed: 0.00001, speed: 0.00001, hasOBU: true });
		const v2 = makeVehicle({ id: 1, roadId: 'r1', laneIndex: 1, progress: 0.49, baseSpeed: 0.00001, speed: 0.00001, hasOBU: true });

		const state = createState([]);
		state.vehicles = [v1, v2];
		state.nextVehicleId = 2;

		const result = tick(state, [road], [rvu], [], 1000, 16);
		const challengeIds = result.challenges.map((c) => c.id);
		expect(new Set(challengeIds).size).toBe(challengeIds.length);
		expect(result.nextChallengeId).toBe(challengeIds.length);
	});
});
