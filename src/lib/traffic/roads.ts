import type { Point, Road, RVU, Lane, Intersection, TrafficSignal } from './types.js';
import { computeRoadLength, positionOnRoad } from './simulation.js';

const LANE_WIDTH = 5;
const EPSILON = 2;

function makeLanes(count: number): Lane[] {
	const lanes: Lane[] = [];
	for (let i = 0; i < count; i++) {
		lanes.push({
			index: i,
			direction: i < count / 2 ? 'forward' : 'reverse',
			offset: (i - (count - 1) / 2) * LANE_WIDTH
		});
	}
	return lanes;
}

export function getRoadWidth(road: Road): number {
	return road.lanes.length * LANE_WIDTH + 2;
}

export function createSampleRoads(): Road[] {
	const defs: { id: string; points: Point[]; laneCount: number }[] = [
		{
			id: 'highway-1',
			points: [
				{ x: 0, y: 200 },
				{ x: 200, y: 180 },
				{ x: 400, y: 200 },
				{ x: 600, y: 220 },
				{ x: 800, y: 200 }
			],
			laneCount: 4
		},
		{
			id: 'highway-2',
			points: [
				{ x: 0, y: 350 },
				{ x: 250, y: 330 },
				{ x: 400, y: 344 },
				{ x: 500, y: 350 },
				{ x: 800, y: 340 }
			],
			laneCount: 4
		},
		{
			id: 'connector-1',
			points: [
				{ x: 185, y: 120 },
				{ x: 200, y: 180 },
				{ x: 220, y: 250 },
				{ x: 250, y: 330 },
				{ x: 265, y: 390 }
			],
			laneCount: 2
		},
		{
			id: 'avenue-1',
			points: [
				{ x: 400, y: 0 },
				{ x: 400, y: 200 },
				{ x: 400, y: 344 },
				{ x: 400, y: 500 }
			],
			laneCount: 4
		},
		{
			id: 'side-street',
			points: [
				{ x: 580, y: 0 },
				{ x: 590, y: 50 },
				{ x: 620, y: 160 },
				{ x: 600, y: 220 },
				{ x: 580, y: 280 }
			],
			laneCount: 2
		}
	];

	return defs.map((d) => ({
		id: d.id,
		points: d.points,
		length: computeRoadLength(d.points),
		lanes: makeLanes(d.laneCount),
		startIsIntersection: false,
		endIsIntersection: false
	}));
}

/**
 * Mark which road endpoints coincide with intersections so that
 * vehicles don't spawn/despawn right at junctions.
 */
export function markIntersectionEndpoints(roads: Road[], intersections: Intersection[]): void {
	for (const road of roads) {
		for (const int of intersections) {
			for (const member of int.roads) {
				if (member.roadId !== road.id) continue;
				if (member.pointIndex === 0) {
					road.startIsIntersection = true;
				}
				if (member.pointIndex === road.points.length - 1) {
					road.endIsIntersection = true;
				}
			}
		}
	}
}

function pointsClose(a: Point, b: Point): boolean {
	return Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;
}

/** Compute progress (0-1) of a specific point index along the road */
function progressAtPointIndex(road: Road, pointIndex: number): number {
	if (pointIndex === 0) return 0;
	if (pointIndex >= road.points.length - 1) return 1;
	let dist = 0;
	for (let i = 1; i <= pointIndex; i++) {
		const dx = road.points[i].x - road.points[i - 1].x;
		const dy = road.points[i].y - road.points[i - 1].y;
		dist += Math.sqrt(dx * dx + dy * dy);
	}
	return dist / road.length;
}

export function findIntersections(roads: Road[]): Intersection[] {
	const intersections: Intersection[] = [];
	let id = 0;

	for (let i = 0; i < roads.length; i++) {
		for (let pi = 0; pi < roads[i].points.length; pi++) {
			const pt = roads[i].points[pi];

			// Check if this point already belongs to a found intersection
			const existing = intersections.find((int) =>
				int.roads.some((r) => r.roadId === roads[i].id && r.pointIndex === pi)
			);
			if (existing) continue;

			const members: Intersection['roads'] = [
				{
					roadId: roads[i].id,
					pointIndex: pi,
					progress: progressAtPointIndex(roads[i], pi)
				}
			];

			for (let j = 0; j < roads.length; j++) {
				if (j === i) continue;
				for (let pj = 0; pj < roads[j].points.length; pj++) {
					if (pointsClose(pt, roads[j].points[pj])) {
						members.push({
							roadId: roads[j].id,
							pointIndex: pj,
							progress: progressAtPointIndex(roads[j], pj)
						});
					}
				}
			}

			if (members.length >= 2) {
				intersections.push({
					id: `int-${id++}`,
					position: pt,
					roads: members
				});
			}
		}
	}

	return intersections;
}

export function createTrafficSignals(intersections: Intersection[]): TrafficSignal[] {
	return intersections
		.filter((int) => int.roads.length >= 2)
		.map((int) => {
			const greenDuration = 4000;
			const yellowDuration = 1000;
			const roadOrder = int.roads.map((r) => r.roadId);
			// Deduplicate in case a road passes through the same intersection twice
			const uniqueRoads = [...new Set(roadOrder)];
			const cycleDuration = (greenDuration + yellowDuration) * uniqueRoads.length;
			return {
				intersectionId: int.id,
				greenDuration,
				yellowDuration,
				roadOrder: uniqueRoads,
				cycleDuration,
				// Stagger start so not all intersections are in sync
				cycleProgress: Math.random() * cycleDuration
			};
		});
}

export function getSignalPhase(
	signal: TrafficSignal,
	roadId: string
): 'green' | 'yellow' | 'red' {
	const idx = signal.roadOrder.indexOf(roadId);
	if (idx === -1) return 'red';

	const phaseLength = signal.greenDuration + signal.yellowDuration;
	const phaseStart = idx * phaseLength;
	const timeInCycle = signal.cycleProgress % signal.cycleDuration;
	const timeIntoPhase = timeInCycle - phaseStart;

	if (timeIntoPhase >= 0 && timeIntoPhase < signal.greenDuration) return 'green';
	if (timeIntoPhase >= signal.greenDuration && timeIntoPhase < phaseLength) return 'yellow';
	return 'red';
}

/** RVUs placed sparsely along roads. */
export function createRVUs(roads: Road[]): RVU[] {
	const roadMap = new Map(roads.map((r) => [r.id, r]));

	const defs = [
		{ id: 'rvu-h1', roadId: 'highway-1', position: 0.35, range: 30 },
		{ id: 'rvu-h1b', roadId: 'highway-1', position: 0.75, range: 30 },
		{ id: 'rvu-h2', roadId: 'highway-2', position: 0.5, range: 30 },
		{ id: 'rvu-c1', roadId: 'connector-1', position: 0.5, range: 25 },
		{ id: 'rvu-a1', roadId: 'avenue-1', position: 0.4, range: 30 },
		{ id: 'rvu-ss', roadId: 'side-street', position: 0.5, range: 25 }
	];

	return defs.map((d) => {
		const road = roadMap.get(d.roadId)!;
		return {
			...d,
			coords: positionOnRoad(road, d.position)
		};
	});
}
