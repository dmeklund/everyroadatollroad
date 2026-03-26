<script lang="ts">
	import TrafficFlow from '$lib/components/TrafficFlow.svelte';
</script>

<svelte:head>
	<title>Every Road a Toll Road</title>
	<meta name="description" content="The case for making every road a toll road. It's time." />
</svelte:head>

<main>
	<h1>Every Road a Toll Road</h1>
	<p class="tagline">It's time.</p>

	<section class="visualization">
		<TrafficFlow />
	</section>
</main>

<style>
	main {
		max-width: 840px;
		margin: 0 auto;
		padding: 2rem;
		text-align: center;
	}

	h1 {
		font-size: 2.5rem;
		margin-bottom: 0.5rem;
	}

	.tagline {
		font-size: 1.25rem;
		color: #666;
		font-style: italic;
	}

	.visualization {
		margin-top: 2rem;
	}
</style>
