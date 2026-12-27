package com.foodienod.map.core

import arrow.core.Either
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CarSimulationTest {
    private fun loadData(): MapData {
        val contract = java.io.File("src/test/resources/contract.json").readText()
        val roads = java.io.File("src/test/resources/roads.json").readText()
        val drivers = java.io.File("src/test/resources/drivers.json").readText()
        return MapDataLoader.parse(contract, roads, drivers).fold({ error -> throw AssertionError(error.message) }, { it })
    }

    @Test
    fun dataLoadsWith1000CarsAndRoadNetwork() {
        val data = loadData()
        assertEquals("https://tiles.openfreemap.org/styles/liberty", data.contract.styleUrl)
        assertEquals(1000, data.contract.simulation.carCount)
        assertEquals(613, data.network.roads.size)
        assertEquals(4914, data.network.roads.sumOf { it.points.size })
        assertTrue(data.network.totalLengthMeters in 300_000.0..400_000.0)
        assertEquals(7.0, data.contract.simulation.minGapMeters, 0.0)
        val simulation = CarSimulation(data.contract, data.network)
        assertEquals(1000, simulation.carCount)
        assertEquals("car-0001", simulation.ids.first())
        assertEquals("car-1000", simulation.ids.last())
    }

    @Test
    fun driversAndDestinationsLoadForCars() {
        val data = loadData()
        assertEquals(1000, data.drivers.size)
        assertEquals(1000, data.drivers.map { it.carId }.toSet().size)
        assertEquals(402, data.drivers.count { it.destination != null })
        val first = data.driverForCar("car-0001")
        assertTrue(first != null)
        assertEquals("Maya Chen", first!!.name)
        assertEquals("Black Ford Escape", first.vehicle)
        assertTrue(first.rating in 4.5..5.0)
        assertTrue(first.trips in 100..3000)
        val destination = first.destination
        assertTrue(destination != null)
        assertEquals("Japantown Peace Plaza", destination!!.name)
        assertTrue(destination.longitude in -122.44..-122.389)
        assertTrue(destination.latitude in 37.762..37.805)
        assertEquals(null, data.driverForCar("car-9999"))
        val noDestination = data.drivers.first { it.destination == null }
        assertEquals("{\"type\":\"FeatureCollection\",\"features\":[]}", CarGeoJson.buildDestination(noDestination.destination))
        val json = CarGeoJson.buildDestination(destination)
        assertTrue(json.contains("Japantown Peace Plaza"))
        assertTrue(json.contains("-122.429800"))
        assertTrue(json.contains("37.785400"))
    }

    @Test
    fun simulationIsDeterministicAndValid() {
        val data = loadData()
        val a = CarSimulation(data.contract, data.network)
        val b = CarSimulation(data.contract, data.network)
        for (i in 0 until a.carCount) {
            assertEquals(a.lngs[i], b.lngs[i], 0.0)
            assertEquals(a.lats[i], b.lats[i], 0.0)
            assertEquals(a.speedMps[i], b.speedMps[i], 0.0)
            assertTrue(a.speedMps[i] >= 6.0 && a.speedMps[i] <= 15.0)
        }
        val bounds = data.network.roads.flatMap { it.points }
        val minLng = bounds.minOf { it.longitude }
        val maxLng = bounds.maxOf { it.longitude }
        val minLat = bounds.minOf { it.latitude }
        val maxLat = bounds.maxOf { it.latitude }
        for (i in 0 until a.carCount) {
            assertTrue(a.lngs[i] in minLng - 0.001..maxLng + 0.001)
            assertTrue(a.lats[i] in minLat - 0.001..maxLat + 0.001)
        }
    }

    @Test
    fun movementIsBoundedAndCountStaysAt1000AfterRespawns() {
        val data = loadData()
        val simulation = CarSimulation(data.contract, data.network)
        val before = DoubleArray(simulation.carCount) { simulation.distanceM[it] }
        simulation.tick(1.0)
        val maxStep = 15.0 / 20.0 + 0.001
        for (i in 0 until simulation.carCount) {
            assertTrue(kotlin.math.abs(simulation.distanceM[i] - before[i]) <= maxStep || simulation.distanceM[i] == 0.0 || simulation.distanceM[i] == data.network.roads[simulation.roadIndex[i]].lengthMeters)
        }
        for (step in 0 until 600) simulation.tick(4.0)
        assertEquals(1000, simulation.carCount)
        assertEquals(601, simulation.tickCount)
    }

    @Test
    fun carsKeepMinimumGapOnSameRoadAndDirection() {
        val data = loadData()
        val simulation = CarSimulation(data.contract, data.network)
        val minGap = data.contract.simulation.minGapMeters
        repeat(300) {
            simulation.tick(4.0)
            val groups = HashMap<Int, ArrayList<Int>>()
            for (i in 0 until simulation.carCount) {
                val key = simulation.roadIndex[i] * 2 + if (simulation.direction[i] > 0) 1 else 0
                groups.getOrPut(key) { ArrayList() }.add(i)
            }
            for (group in groups.values) {
                if (group.size < 2) continue
                val sorted = group.sortedWith(compareBy<Int> { simulation.distanceM[it] }.thenBy { it })
                val roadLength = data.network.roads[simulation.roadIndex[sorted[0]]].lengthMeters
                for (k in 1 until sorted.size) {
                    val ahead = sorted[k - 1]
                    val behind = sorted[k]
                    if (simulation.distanceM[ahead] <= 0.001 || simulation.distanceM[behind] >= roadLength - 0.001) continue
                    val gap = simulation.distanceM[behind] - simulation.distanceM[ahead]
                    assertTrue("gap $gap m between cars $ahead and $behind", gap >= minGap - 1e-6)
                }
            }
        }
    }

    @Test
    fun slowFrameDoesNotJumpAndZeroScaleDoesNotMove() {
        val data = loadData()
        val simulation = CarSimulation(data.contract, data.network)
        val distance = simulation.distanceM.copyOf()
        simulation.tick(1.0, 0.0)
        for (i in 0 until simulation.carCount) assertEquals(distance[i], simulation.distanceM[i], 0.0)
        val tickBefore = simulation.tickCount
        simulation.tick(1.0, 1.0)
        assertEquals(tickBefore + 1, simulation.tickCount)
    }

    @Test
    fun speedScaleMovesFaster() {
        val data = loadData()
        val slow = CarSimulation(data.contract, data.network)
        val fast = CarSimulation(data.contract, data.network)
        val start = slow.distanceM.copyOf()
        slow.tick(1.0)
        fast.tick(3.0)
        var faster = 0
        for (i in 0 until slow.carCount) {
            val slowDelta = kotlin.math.abs(slow.distanceM[i] - start[i])
            val fastDelta = kotlin.math.abs(fast.distanceM[i] - start[i])
            if (fastDelta > slowDelta) faster += 1
        }
        assertTrue("expected most cars to move farther at 3x: $faster", faster > 900)
    }

    @Test
    fun selectionAndNearestUseArrowEither() {
        val data = loadData()
        val simulation = CarSimulation(data.contract, data.network)
        val ok = simulation.selectCar("car-0500")
        assertTrue(ok is Either.Right)
        assertEquals(499, (ok as Either.Right).value)
        val bad = simulation.selectCar("car-9999")
        assertTrue(bad is Either.Left)
        val nearest = simulation.nearestCar(simulation.lngs[123], simulation.lats[123])
        assertTrue(nearest is Either.Right)
        assertEquals(123, (nearest as Either.Right).value)
        val none = simulation.nearestCar(-10.0, 10.0)
        assertTrue(none is Either.Left)
    }

    @Test
    fun geojsonContainsAllCarsAndSpeedBands() {
        val data = loadData()
        val simulation = CarSimulation(data.contract, data.network)
        val json = CarGeoJson.build(simulation, 0)
        assertTrue(json.startsWith("{\"type\":\"FeatureCollection\",\"features\":["))
        assertEquals(1000, Regex("\"type\":\"Feature\"").findAll(json).count())
        assertTrue(json.contains("\"id\":\"car-0001\""))
        assertTrue(json.contains("\"id\":\"car-1000\""))
        assertTrue(json.contains("\"selected\":true"))
        assertNotEquals(CarGeoJson.colorFor(simulation, 1, 0), CarGeoJson.colorFor(simulation, 0, 0))
    }
}
