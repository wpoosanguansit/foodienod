package com.foodienod.map.core

import arrow.core.Either
import arrow.core.left
import arrow.core.right

/** A recoverable map error. The functional core never throws for expected failures. */
data class MapError(val message: String) {
    override fun toString(): String = message
}

data class Coordinate(val longitude: Double, val latitude: Double) {
    fun distanceMetersTo(other: Coordinate): Double {
        val midLat = Math.toRadians((latitude + other.latitude) * 0.5)
        val dx = (other.longitude - longitude) * 111_320.0 * Math.cos(midLat)
        val dy = (other.latitude - latitude) * 110_570.0
        return Math.hypot(dx, dy)
    }
}

data class Road(
    val id: String,
    val name: String,
    val points: List<Coordinate>,
    val cumulativeMeters: DoubleArray,
    val lengthMeters: Double,
) {
    fun pointAt(distanceMeters: Double): Pair<Coordinate, Double> {
        val clamped = distanceMeters.coerceIn(0.0, lengthMeters)
        var low = 0
        var high = cumulativeMeters.size - 1
        while (low < high) {
            val mid = (low + high) / 2
            if (cumulativeMeters[mid] >= clamped) high = mid else low = mid + 1
        }
        val segmentEnd = low.coerceAtLeast(1)
        val start = points[segmentEnd - 1]
        val end = points[segmentEnd]
        val startDistance = cumulativeMeters[segmentEnd - 1]
        val segmentLength = cumulativeMeters[segmentEnd] - startDistance
        val t = if (segmentLength <= 0.0) 0.0 else (clamped - startDistance) / segmentLength
        val lng = start.longitude + (end.longitude - start.longitude) * t
        val lat = start.latitude + (end.latitude - start.latitude) * t
        val bearing = bearingDegrees(start, end)
        return Coordinate(lng, lat) to bearing
    }

    companion object {
        fun build(id: String, name: String, points: List<Coordinate>): Road? {
            if (points.size < 2) return null
            val cumulative = DoubleArray(points.size)
            for (index in 1 until points.size) {
                cumulative[index] = cumulative[index - 1] + points[index - 1].distanceMetersTo(points[index])
            }
            return Road(id, name, points, cumulative, cumulative.last())
        }

        fun bearingDegrees(from: Coordinate, to: Coordinate): Double {
            val dLng = Math.toRadians(to.longitude - from.longitude)
            val lat1 = Math.toRadians(from.latitude)
            val lat2 = Math.toRadians(to.latitude)
            val y = Math.sin(dLng) * Math.cos(lat2)
            val x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
            return (Math.toDegrees(Math.atan2(y, x)) + 360.0) % 360.0
        }
    }
}

/** Roads plus cumulative lengths for length-weighted selection. */
class RoadNetwork(val roads: List<Road>) {
    val cumulativeRoadMeters: DoubleArray
    val totalLengthMeters: Double

    init {
        val cumulative = DoubleArray(roads.size)
        var total = 0.0
        for (index in roads.indices) {
            total += roads[index].lengthMeters
            cumulative[index] = total
        }
        cumulativeRoadMeters = cumulative
        totalLengthMeters = total
    }

    fun roadIndexFor(randomFraction: Double): Int {
        if (roads.isEmpty()) return 0
        val target = randomFraction.coerceIn(0.0, 0.999999999) * totalLengthMeters
        var low = 0
        var high = cumulativeRoadMeters.size - 1
        while (low < high) {
            val mid = (low + high) / 2
            if (cumulativeRoadMeters[mid] > target) high = mid else low = mid + 1
        }
        return low
    }

    companion object {
        fun build(roads: List<Road>): Either<MapError, RoadNetwork> =
            if (roads.isEmpty()) MapError("Road network is empty").left() else RoadNetwork(roads).right()
    }
}

data class RenderingContract(
    val circleRadiusPx: Float,
    val selectedRadiusPx: Float,
    val strokeWidthPx: Float,
    val maxUpdateHz: Int,
    val fastThresholdMps: Double,
    val slowThresholdMps: Double,
)

data class ColorContract(
    val fast: String,
    val medium: String,
    val slow: String,
    val selected: String,
    val stroke: String,
)

data class SimulationContract(
    val carCount: Int,
    val tickHz: Int,
    val seed: Int,
    val speedMinMps: Double,
    val speedMaxMps: Double,
    val speedScales: List<Double>,
    val defaultSpeedScale: Double,
    val laneOffsetDegrees: Double,
    val minGapMeters: Double,
    val selectedCarId: String,
)

data class MapContract(
    val styleUrl: String,
    val attribution: String,
    val center: Coordinate,
    val zoom: Double,
    val minZoom: Double,
    val maxZoom: Double,
    val simulation: SimulationContract,
    val colors: ColorContract,
    val rendering: RenderingContract,
)

data class Destination(
    val name: String,
    val address: String,
    val longitude: Double,
    val latitude: Double,
)

data class DriverProfile(
    val carId: String,
    val name: String,
    val vehicle: String,
    val rating: Double,
    val trips: Int,
    /** Self-reported destination, or null when the driver did not enter one. */
    val destination: Destination?,
)

data class MapData(
    val contract: MapContract,
    val network: RoadNetwork,
    val drivers: List<DriverProfile> = emptyList(),
) {
    private val driversByCarId: Map<String, DriverProfile> = drivers.associateBy { it.carId }

    fun driverForCar(carId: String): DriverProfile? = driversByCarId[carId]
}

/** Speed bands from the shared contract. */
enum class SpeedBand(val property: String) {
    FAST("fast"),
    MEDIUM("medium"),
    SLOW("slow");

    companion object {
        fun of(speedMps: Double, rendering: RenderingContract): SpeedBand = when {
            speedMps >= rendering.fastThresholdMps -> FAST
            speedMps >= rendering.slowThresholdMps -> MEDIUM
            else -> SLOW
        }
    }
}
