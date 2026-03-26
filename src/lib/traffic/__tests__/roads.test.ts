import { describe, it, expect } from 'vitest';
import {
	createSampleRoads,
	createRVUs,
	findIntersections,
	createTrafficSignals,
	markIntersectionEndpoints,
	getSignalPhase,
	getRoadWidth
} from '../roads.js';

// ---------------------------------------------------------------------------
// createSampleRoads
// ---------------------------------------------------------------------------

describe('createSampleRoads', () => {
	const roads = createSampleRoads();

	it('creates 5 roads', () => {
		expect(roads).toHaveLength(5);
	});

	it('gives each road a unique id', () => {
		const ids = roads.map((r) => r.id);
		expect(new Set(ids).size).toBe(5);
	});

	it('computes positive lengths', () => {
		for (const road of roads) {
			expect(road.length).toBeGreaterThan(0);
		}
	});

	it('assigns lanes to each road', () => {
		for (const road of roads) {
			expect(road.lanes.length).toBeGreaterThanOrEqual(2);
		}
	});

	it('highways have 4 lanes', () => {
		const h1 = roads.find((r) => r.id === 'highway-1')!;
		const h2 = roads.find((r) => r.id === 'highway-2')!;
		expect(h1.lanes).toHaveLength(4);
		expect(h2.lanes).toHaveLength(4);
	});

	it('connector and side-street have 2 lanes', () => {
		const c = roads.find((r) => r.id === 'connector-1')!;
		const s = roads.find((r) => r.id === 'side-street')!;
		expect(c.lanes).toHaveLength(2);
		expect(s.lanes).toHaveLength(2);
	});

	it('each road has both forward and reverse lanes', () => {
		for (const road of roads) {
			const directions = new Set(road.lanes.map((l) => l.direction));
			expect(directions.has('forward')).toBe(true);
			expect(directions.has('reverse')).toBe(true);
		}
	});

	it('lane indices are sequential starting at 0', () => {
		for (const road of roads) {
			const indices = road.lanes.map((l) => l.index).sort((a, b) => a - b);
			for (let i = 0; i < indices.length; i++) {
				expect(indices[i]).toBe(i);
			}
		}
	});

	it('lane offsets are symmetric around zero', () => {
		for (const road of roads) {
			const offsets = road.lanes.map((l) => l.offset).sort((a, b) => a - b);
			const sum = offsets.reduce((a, b) => a + b, 0);
			expect(sum).toBeCloseTo(0);
		}
	});
});

// ---------------------------------------------------------------------------
// getRoadWidth
// ---------------------------------------------------------------------------

describe('getRoadWidth', () => {
	const roads = createSampleRoads();

	it('4-lane roads are wider than 2-lane roads', () => {
		const h1 = roads.find((r) => r.id === 'highway-1')!;
		const c1 = roads.find((r) => r.id === 'connector-1')!;
		expect(getRoadWidth(h1)).toBeGreaterThan(getRoadWidth(c1));
	});

	it('returns a positive value', () => {
		for (const road of roads) {
			expect(getRoadWidth(road)).toBeGreaterThan(0);
		}
	});
});

// ---------------------------------------------------------------------------
// findIntersections
// ---------------------------------------------------------------------------

describe('findIntersections', () => {
	const roads = createSampleRoads();
	const intersections = findIntersections(roads);

	it('finds the expected intersections', () => {
		// highway-1/connector-1 at (200,180)
		// highway-2/connector-1 at (250,330)
		// highway-1/avenue-1 at (400,200)
		// highway-2/avenue-1 at (400,344)
		// highway-1/side-street at (600,220)
		expect(intersections.length).toBe(5);
	});

	it('each intersection has at least 2 roads', () => {
		for (const int of intersections) {
			expect(int.roads.length).toBeGreaterThanOrEqual(2);
		}
	});

	it('intersection roads reference valid road ids', () => {
		const roadIds = new Set(roads.map((r) => r.id));
		for (const int of intersections) {
			for (const member of int.roads) {
				expect(roadIds.has(member.roadId)).toBe(true);
			}
		}
	});

	it('intersection progress values are between 0 and 1', () => {
		for (const int of intersections) {
			for (const member of int.roads) {
				expect(member.progress).toBeGreaterThanOrEqual(0);
				expect(member.progress).toBeLessThanOrEqual(1);
			}
		}
	});

	it('does not create duplicate intersections for the same point', () => {
		// Each pair of (roadId, pointIndex) should appear in at most one intersection
		const seen = new Set<string>();
		for (const int of intersections) {
			for (const member of int.roads) {
				const key = `${member.roadId}:${member.pointIndex}`;
				expect(seen.has(key)).toBe(false);
				seen.add(key);
			}
		}
	});

	it('finds highway-1 / avenue-1 intersection near (400, 200)', () => {
		const int = intersections.find((i) =>
			i.roads.some((r) => r.roadId === 'highway-1') &&
			i.roads.some((r) => r.roadId === 'avenue-1')
		);
		expect(int).toBeDefined();
		expect(int!.position.x).toBeCloseTo(400, 0);
		expect(int!.position.y).toBeCloseTo(200, 0);
	});
});

// ---------------------------------------------------------------------------
// createTrafficSignals
// ---------------------------------------------------------------------------

describe('createTrafficSignals', () => {
	const roads = createSampleRoads();
	const intersections = findIntersections(roads);
	const signals = createTrafficSignals(intersections);

	it('creates one signal per intersection', () => {
		expect(signals.length).toBe(intersections.length);
	});

	it('each signal references a valid intersection', () => {
		const intIds = new Set(intersections.map((i) => i.id));
		for (const signal of signals) {
			expect(intIds.has(signal.intersectionId)).toBe(true);
		}
	});

	it('cycle duration equals (green + yellow) * number of roads', () => {
		for (const signal of signals) {
			const expected = (signal.greenDuration + signal.yellowDuration) * signal.roadOrder.length;
			expect(signal.cycleDuration).toBe(expected);
		}
	});

	it('roadOrder contains only unique road IDs', () => {
		for (const signal of signals) {
			expect(new Set(signal.roadOrder).size).toBe(signal.roadOrder.length);
		}
	});

	it('cycleProgress starts within valid range', () => {
		for (const signal of signals) {
			expect(signal.cycleProgress).toBeGreaterThanOrEqual(0);
			expect(signal.cycleProgress).toBeLessThan(signal.cycleDuration);
		}
	});
});

// ---------------------------------------------------------------------------
// getSignalPhase
// ---------------------------------------------------------------------------

describe('getSignalPhase', () => {
	it('returns green for the first road at cycle start', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 0
		};
		expect(getSignalPhase(signal, 'road-a')).toBe('green');
	});

	it('returns yellow for the first road after green duration', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 4500
		};
		expect(getSignalPhase(signal, 'road-a')).toBe('yellow');
	});

	it('returns red for the first road during second roads phase', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 6000
		};
		expect(getSignalPhase(signal, 'road-a')).toBe('red');
	});

	it('returns green for the second road during its phase', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 5500
		};
		expect(getSignalPhase(signal, 'road-b')).toBe('green');
	});

	it('returns red for an unknown road', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 0
		};
		expect(getSignalPhase(signal, 'road-c')).toBe('red');
	});

	it('handles 3-road intersection', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b', 'road-c'],
			cycleDuration: 15000,
			cycleProgress: 10500
		};
		// road-c phase starts at 10000, green until 14000
		expect(getSignalPhase(signal, 'road-c')).toBe('green');
		expect(getSignalPhase(signal, 'road-a')).toBe('red');
		expect(getSignalPhase(signal, 'road-b')).toBe('red');
	});

	it('wraps around the cycle correctly', () => {
		const signal = {
			intersectionId: 'int-0',
			greenDuration: 4000,
			yellowDuration: 1000,
			roadOrder: ['road-a', 'road-b'],
			cycleDuration: 10000,
			cycleProgress: 10000 // wraps to 0
		};
		// cycleProgress % cycleDuration = 0, so road-a is green
		expect(getSignalPhase(signal, 'road-a')).toBe('green');
	});
});

// ---------------------------------------------------------------------------
// createRVUs
// ---------------------------------------------------------------------------

describe('createRVUs', () => {
	const roads = createSampleRoads();
	const rvus = createRVUs(roads);

	it('creates 6 RVUs', () => {
		expect(rvus).toHaveLength(6);
	});

	it('each RVU has unique id', () => {
		const ids = rvus.map((r) => r.id);
		expect(new Set(ids).size).toBe(6);
	});

	it('each RVU references a valid road', () => {
		const roadIds = new Set(roads.map((r) => r.id));
		for (const rvu of rvus) {
			expect(roadIds.has(rvu.roadId)).toBe(true);
		}
	});

	it('RVU positions are between 0 and 1', () => {
		for (const rvu of rvus) {
			expect(rvu.position).toBeGreaterThan(0);
			expect(rvu.position).toBeLessThan(1);
		}
	});

	it('RVU coords lie on their respective road', () => {
		const roadMap = new Map(roads.map((r) => [r.id, r]));
		for (const rvu of rvus) {
			const road = roadMap.get(rvu.roadId)!;
			// Coords should be near the road's bounding box at minimum
			const xs = road.points.map((p) => p.x);
			const ys = road.points.map((p) => p.y);
			expect(rvu.coords.x).toBeGreaterThanOrEqual(Math.min(...xs) - 1);
			expect(rvu.coords.x).toBeLessThanOrEqual(Math.max(...xs) + 1);
			expect(rvu.coords.y).toBeGreaterThanOrEqual(Math.min(...ys) - 1);
			expect(rvu.coords.y).toBeLessThanOrEqual(Math.max(...ys) + 1);
		}
	});

	it('each RVU has a positive range', () => {
		for (const rvu of rvus) {
			expect(rvu.range).toBeGreaterThan(0);
		}
	});
});

// ---------------------------------------------------------------------------
// markIntersectionEndpoints
// ---------------------------------------------------------------------------

describe('markIntersectionEndpoints', () => {
	it('no road has intersection-marked endpoints (all roads extend past junctions)', () => {
		const roads = createSampleRoads();
		const intersections = findIntersections(roads);
		markIntersectionEndpoints(roads, intersections);

		for (const road of roads) {
			expect(road.startIsIntersection).toBe(false);
			expect(road.endIsIntersection).toBe(false);
		}
	});
});
