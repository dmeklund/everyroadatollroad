export interface Point {
	x: number;
	y: number;
}

export type LaneDirection = 'forward' | 'reverse';

export interface Lane {
	index: number;
	direction: LaneDirection;
	/** Perpendicular offset from road centerline in SVG units */
	offset: number;
}

export interface Road {
	id: string;
	points: Point[];
	/** Total path length in SVG units */
	length: number;
	lanes: Lane[];
	/** Whether the start (progress=0) endpoint is at an intersection */
	startIsIntersection: boolean;
	/** Whether the end (progress=1) endpoint is at an intersection */
	endIsIntersection: boolean;
}

export interface Intersection {
	id: string;
	position: Point;
	/** Roads meeting at this intersection, with the point index on each road */
	roads: { roadId: string; pointIndex: number; progress: number }[];
}

export type SignalPhase = 'green' | 'yellow' | 'red';

export interface TrafficSignal {
	intersectionId: string;
	/** Duration of green per road in ms */
	greenDuration: number;
	/** Duration of yellow per road in ms */
	yellowDuration: number;
	/** Road IDs in cycle order */
	roadOrder: string[];
	/** Total cycle length in ms */
	cycleDuration: number;
	/** Current position in the cycle */
	cycleProgress: number;
}

export interface RVU {
	id: string;
	roadId: string;
	position: number;
	coords: Point;
	range: number;
}

export interface Vehicle {
	id: number;
	roadId: string;
	laneIndex: number;
	/** Progress along the road, 0-1 */
	progress: number;
	/** Desired speed in progress-units per ms */
	baseSpeed: number;
	/** Effective speed after following/signal constraints */
	speed: number;
	/** Current position with lane offset applied */
	position: Point;
	/** Hex color */
	color: string;
	/** Whether this vehicle has a functioning OBU */
	hasOBU: boolean;
}

/** A challenge-response event between an RVU and a passing vehicle */
export interface ChallengeEvent {
	id: number;
	rvuId: string;
	vehicleId: number;
	position: Point;
	compliant: boolean;
	createdAt: number;
}

export interface SimulationState {
	vehicles: Vehicle[];
	challenges: ChallengeEvent[];
	signals: TrafficSignal[];
	nextVehicleId: number;
	nextChallengeId: number;
}
