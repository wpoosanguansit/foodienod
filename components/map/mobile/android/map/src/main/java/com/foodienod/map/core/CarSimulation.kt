package com.foodienod.map.core

import arrow.core.Either
import arrow.core.raise.either
import arrow.core.raise.ensure
import kotlin.math.cos
import kotlin.math.sin

/**
 * Deterministic 1,000-car simulation. Positions live in flat primitive arrays
 * and are reused on every tick; no allocation happens in [tick].
 */
class CarSimulation(val contract: MapContract, val network: RoadNetwork) {
    val carCount: Int = contract.simulation.carCount
    val ids: Array<String> = Array(carCount) { carId(it) }
    val roadIndex = IntArray(carCount)
    val direction = IntArray(carCount)
    val distanceM = DoubleArray(carCount)
    val speedMps = DoubleArray(carCount)
    val lngs = DoubleArray(carCount)
    val lats = DoubleArray(carCount)
    val headings = FloatArray(carCount)
    val bands: Array<SpeedBand> = Array(carCount) { SpeedBand.SLOW }
    var tickCount: Int = 0
        private set

    private val random = Mulberry32(contract.simulation.seed)

    init {
        val minSpeed = contract.simulation.speedMinMps
        val maxSpeed = contract.simulation.speedMaxMps
        for (index in 0 until carCount) {
            val road = network.roadIndexFor(random.next())
            roadIndex[index] = road
            direction[index] = if (random.next() < 0.5) -1 else 1
            distanceM[index] = random.next() * network.roads[road].lengthMeters
            speedMps[index] = minSpeed + random.next() * (maxSpeed - minSpeed)
        }
        writeAllPositions()
    }

    /** Advance by one tick. Returns the number of respawns. */
    fun tick(speedScale: Double, dtFactor: Double = 1.0): Int {
        val scale = if (speedScale.isFinite() && speedScale > 0.0) speedScale else 1.0
        val frame = dtFactor.coerceIn(0.0, 1.0)
        val dt = (1.0 / contract.simulation.tickHz) * scale * frame
        var respawns = 0
        for (index in 0 until carCount) {
            val dir = direction[index]
            var road = network.roads[roadIndex[index]]
            var distance = distanceM[index] + dir * speedMps[index] * dt
            if (distance < 0.0 || distance > road.lengthMeters) {
                val nextRoad = network.roadIndexFor(safeRandom())
                road = network.roads[nextRoad]
                roadIndex[index] = nextRoad
                distance = if (dir > 0) 0.0 else road.lengthMeters
                speedMps[index] = contract.simulation.speedMinMps +
                    safeRandom() * (contract.simulation.speedMaxMps - contract.simulation.speedMinMps)
                respawns += 1
            }
            distanceM[index] = distance
            writePosition(index, road)
        }
        tickCount += 1
        return respawns
    }

    fun carIndexFromId(id: String): Int {
        val match = Regex("^car-(\\d{4})$").matchEntire(id.trim().lowercase()) ?: return -1
        val number = match.groupValues[1].toIntOrNull() ?: return -1
        return if (number in 1..carCount) number - 1 else -1
    }

    /** Validate and select a car id, using Arrow's Raise API for the failure path. */
    fun selectCar(id: String): Either<MapError, Int> =
        either<String, Int> {
            val index = carIndexFromId(id)
            ensure(index >= 0) { "Unknown car id: $id (expected car-0001 to car-${carCount.toString().padStart(4, '0')})" }
            index
        }.mapLeft { MapError(it) }

    /** Nearest car to a tapped point, within [maxDistanceMeters]. */
    fun nearestCar(longitude: Double, latitude: Double, maxDistanceMeters: Double = 600.0): Either<MapError, Int> =
        either<String, Int> {
            var best = -1
            var bestDistance = maxDistanceMeters
            for (index in 0 until carCount) {
                val dx = (lngs[index] - longitude) * 111_320.0 * cos(Math.toRadians(latitude))
                val dy = (lats[index] - latitude) * 110_570.0
                val distance = kotlin.math.hypot(dx, dy)
                if (distance <= bestDistance) {
                    bestDistance = distance
                    best = index
                }
            }
            ensure(best >= 0) { "No car is near that point" }
            best
        }.mapLeft { MapError(it) }

    private fun safeRandom(): Double = random.next().coerceIn(0.0, 0.999999999)

    private fun carId(index: Int): String = "car-${(index + 1).toString().padStart(4, '0')}"

    private fun writeAllPositions() {
        for (index in 0 until carCount) writePosition(index, network.roads[roadIndex[index]])
    }

    private fun writePosition(index: Int, road: Road) {
        val (point, bearing) = road.pointAt(distanceM[index])
        val heading = if (direction[index] > 0) bearing else (bearing + 180.0) % 360.0
        val side = if (index % 2 == 0) 1.0 else -1.0
        val offset = contract.simulation.laneOffsetDegrees * side
        val rad = Math.toRadians(heading)
        lngs[index] = point.longitude + (cos(rad) * offset) / cos(Math.toRadians(point.latitude))
        lats[index] = point.latitude + sin(rad) * offset
        headings[index] = heading.toFloat()
        bands[index] = SpeedBand.of(speedMps[index], contract.rendering)
    }
}
