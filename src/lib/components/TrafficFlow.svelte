<script lang="ts">
	import { onMount } from 'svelte';
	import {
		createSampleRoads,
		createRVUs,
		findIntersections,
		createTrafficSignals,
		markIntersectionEndpoints,
		getSignalPhase,
		getRoadWidth
	} from '$lib/traffic/roads.js';
	import {
		createState,
		tick,
		pointsToPathData,
		offsetPathData
	} from '$lib/traffic/simulation.js';
	import type { SimulationState, Intersection, TrafficSignal } from '$lib/traffic/types.js';

	const roads = createSampleRoads();
	const intersections = findIntersections(roads);
	markIntersectionEndpoints(roads, intersections);
	const rvus = createRVUs(roads);
	const initialSignals = createTrafficSignals(intersections);

	let state: SimulationState = $state(createState(initialSignals));
	let animationFrame: number;

	onMount(() => {
		let lastTime = performance.now();

		function loop(now: number) {
			const dt = Math.min(now - lastTime, 50);
			lastTime = now;
			state = tick(state, roads, rvus, intersections, now, dt);
			animationFrame = requestAnimationFrame(loop);
		}

		animationFrame = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(animationFrame);
	});

	const LANE_WIDTH = 5;

	function signalColor(signal: TrafficSignal, roadId: string): string {
		const phase = getSignalPhase(signal, roadId);
		if (phase === 'green') return '#2ecc71';
		if (phase === 'yellow') return '#f1c40f';
		return '#e74c3c';
	}

	/** Get the two primary road directions at an intersection for signal display */
	function signalDisplayInfo(int: Intersection) {
		const signal = state.signals.find((s) => s.intersectionId === int.id);
		if (!signal) return [];

		const roadMap = new Map(roads.map((r) => [r.id, r]));

		return int.roads.map((member) => {
			const road = roadMap.get(member.roadId);
			if (!road) return null;

			// Get direction of road at this intersection to offset signal dots
			const pi = member.pointIndex;
			let dx = 0, dy = 0;
			if (pi < road.points.length - 1) {
				dx = road.points[pi + 1].x - road.points[pi].x;
				dy = road.points[pi + 1].y - road.points[pi].y;
			} else if (pi > 0) {
				dx = road.points[pi].x - road.points[pi - 1].x;
				dy = road.points[pi].y - road.points[pi - 1].y;
			}
			const len = Math.sqrt(dx * dx + dy * dy) || 1;
			// Perpendicular offset for signal dot placement
			const nx = -dy / len;
			const ny = dx / len;
			const offset = getRoadWidth(road) / 2 + 4;

			return {
				roadId: member.roadId,
				color: signalColor(signal, member.roadId),
				// Place signal dot to the side of the road
				x: int.position.x + nx * offset,
				y: int.position.y + ny * offset
			};
		}).filter((d) => d !== null);
	}

	/** Generate lane divider offsets for a road */
	function laneDividerOffsets(road: typeof roads[0]): number[] {
		if (road.lanes.length <= 1) return [];
		const offsets: number[] = [];
		// Center line (between directions)
		offsets.push(0);
		// Additional lane dividers within each direction group
		const half = road.lanes.length / 2;
		for (let i = 1; i < half; i++) {
			const offset = (i - (half - 1) / 2) * LANE_WIDTH;
			// Only add if not already the center line (offset 0)
			if (Math.abs(offset) > 0.1) {
				offsets.push(-offset);
				offsets.push(offset);
			}
		}
		return offsets;
	}
</script>

<div class="traffic-container">
	<svg viewBox="0 0 800 500" xmlns="http://www.w3.org/2000/svg">
		<defs>
			<radialGradient id="rvu-glow">
				<stop offset="0%" stop-color="#f1c40f" stop-opacity="0.15" />
				<stop offset="100%" stop-color="#f1c40f" stop-opacity="0" />
			</radialGradient>
		</defs>

		<!-- Road surfaces -->
		{#each roads as road (road.id)}
			<path
				d={pointsToPathData(road.points)}
				class="road"
				stroke-width={getRoadWidth(road)}
			/>
		{/each}

		<!-- Lane dividers -->
		{#each roads as road (road.id)}
			<!-- Center line (solid yellow — separates directions) -->
			{#if road.lanes.length >= 2}
				<path
					d={offsetPathData(road, 0)}
					class="lane-center-line"
				/>
			{/if}
			<!-- Lane dividers within direction groups (dashed white) -->
			{#each laneDividerOffsets(road).filter((o) => Math.abs(o) > 0.1) as offset}
				<path
					d={offsetPathData(road, offset)}
					class="lane-divider"
				/>
			{/each}
		{/each}

		<!-- RVU range indicators -->
		{#each rvus as rvu (rvu.id)}
			<circle
				cx={rvu.coords.x}
				cy={rvu.coords.y}
				r={rvu.range}
				fill="url(#rvu-glow)"
				class="rvu-range"
			/>
		{/each}

		<!-- RVU units -->
		{#each rvus as rvu (rvu.id)}
			<g class="rvu" transform="translate({rvu.coords.x},{rvu.coords.y})">
				<rect x="-7" y="-5" width="14" height="10" rx="2" />
				<line x1="0" y1="-5" x2="0" y2="-11" />
				<circle cx="0" cy="-12" r="1.5" />
			</g>
		{/each}

		<!-- Traffic signals at intersections -->
		{#each intersections as int (int.id)}
			{#each signalDisplayInfo(int) as dot}
				<circle
					cx={dot.x}
					cy={dot.y}
					r="3.5"
					fill={dot.color}
					class="signal-light"
				/>
			{/each}
		{/each}

		<!-- Challenge-response events -->
		{#each state.challenges as challenge (challenge.id)}
			<circle
				cx={challenge.position.x}
				cy={challenge.position.y}
				r="8"
				class="challenge"
				class:compliant={challenge.compliant}
				class:non-compliant={!challenge.compliant}
			/>
		{/each}

		<!-- Vehicles -->
		{#each state.vehicles as vehicle (vehicle.id)}
			<g transform="translate({vehicle.position.x},{vehicle.position.y})">
				<circle r="3" fill={vehicle.color} class="vehicle" />
				{#if vehicle.hasOBU}
					<circle r="1.2" cy="-5" class="obu-indicator" />
				{/if}
			</g>
		{/each}
	</svg>

	<div class="legend">
		<div class="legend-item">
			<span class="legend-swatch rvu-swatch"></span> RVU
		</div>
		<div class="legend-item">
			<span class="legend-swatch obu-swatch"></span> Vehicle with OBU
		</div>
		<div class="legend-item">
			<span class="legend-swatch noncompliant-swatch"></span> No OBU
		</div>
		<div class="legend-item">
			<span class="legend-swatch compliant-ring"></span> Proof accepted
		</div>
		<div class="legend-item">
			<span class="legend-swatch alert-ring"></span> Escalate to ID
		</div>
		<div class="legend-item">
			<span class="legend-swatch signal-green"></span><span class="legend-swatch signal-red"></span> Traffic signals
		</div>
	</div>
</div>

<style>
	.traffic-container {
		width: 100%;
		max-width: 800px;
		margin: 0 auto;
	}

	svg {
		width: 100%;
		height: auto;
		background: #1a1a2e;
		border-radius: 8px;
	}

	.road {
		fill: none;
		stroke: #2a2a3a;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.lane-center-line {
		fill: none;
		stroke: #bba24e;
		stroke-width: 0.8;
		opacity: 0.6;
	}

	.lane-divider {
		fill: none;
		stroke: rgba(255, 255, 255, 0.3);
		stroke-width: 0.5;
		stroke-dasharray: 6 4;
	}

	/* RVU styling */
	.rvu rect {
		fill: #2c3e50;
		stroke: #f1c40f;
		stroke-width: 1;
	}

	.rvu line {
		stroke: #f1c40f;
		stroke-width: 1.5;
	}

	.rvu circle {
		fill: #f1c40f;
	}

	.rvu-range {
		animation: pulse 3s ease-in-out infinite;
	}

	@keyframes pulse {
		0%,
		100% {
			opacity: 0.4;
		}
		50% {
			opacity: 1;
		}
	}

	/* Traffic signals */
	.signal-light {
		stroke: rgba(0, 0, 0, 0.4);
		stroke-width: 0.5;
	}

	/* Challenge-response rings */
	.challenge {
		fill: none;
		stroke-width: 2;
		animation: challenge-fade 1.2s ease-out forwards;
	}

	.challenge.compliant {
		stroke: #2ecc71;
	}

	.challenge.non-compliant {
		stroke: #e74c3c;
		stroke-width: 2.5;
		stroke-dasharray: 3 2;
	}

	@keyframes challenge-fade {
		0% {
			r: 4;
			opacity: 1;
		}
		100% {
			r: 16;
			opacity: 0;
		}
	}

	/* Vehicles */
	.vehicle {
		stroke: rgba(255, 255, 255, 0.15);
		stroke-width: 0.5;
	}

	.obu-indicator {
		fill: #2ecc71;
		opacity: 0.8;
	}

	/* Legend */
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.25rem;
		justify-content: center;
		margin-top: 0.75rem;
		font-size: 0.75rem;
		color: #999;
	}

	.legend-item {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.legend-swatch {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 2px;
		flex-shrink: 0;
	}

	.rvu-swatch {
		background: #2c3e50;
		border: 1px solid #f1c40f;
	}

	.obu-swatch {
		background: #8899aa;
	}

	.noncompliant-swatch {
		background: #e74c3c;
	}

	.compliant-ring {
		background: transparent;
		border: 2px solid #2ecc71;
		border-radius: 50%;
	}

	.alert-ring {
		background: transparent;
		border: 2px dashed #e74c3c;
		border-radius: 50%;
	}

	.signal-green {
		background: #2ecc71;
		border-radius: 50%;
		width: 8px;
		height: 8px;
	}

	.signal-red {
		background: #e74c3c;
		border-radius: 50%;
		width: 8px;
		height: 8px;
	}
</style>
