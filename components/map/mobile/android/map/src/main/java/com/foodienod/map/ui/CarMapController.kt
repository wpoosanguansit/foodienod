package com.foodienod.map.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import arrow.core.Either
import com.foodienod.map.core.CarGeoJson
import com.foodienod.map.core.CarSimulation
import com.foodienod.map.core.Destination
import com.foodienod.map.core.DriverProfile
import com.foodienod.map.core.MapData
import com.foodienod.map.core.MapError

/**
 * UI state and tick driver for the live car map. All expected failures are
 * returned as Arrow [Either]; the reactive Compose state only holds the
 * current selection, pause flag, speed and follow mode.
 */
class CarMapController(val data: MapData) {
    val simulation = CarSimulation(data.contract, data.network)
    var isPaused by mutableStateOf(false)
        private set
    var speedScale by mutableStateOf(data.contract.simulation.defaultSpeedScale)
        private set
    var isFollowing by mutableStateOf(false)
        private set
    var selectedIndex by mutableStateOf(
        simulation.selectCar(data.contract.simulation.selectedCarId).fold({ 0 }, { it }),
    )
        private set
    val selectedCarId: String get() = simulation.ids[selectedIndex]
    val selectedDriver: DriverProfile? get() = data.driverForCar(selectedCarId)
    val selectedDestination: Destination? get() = selectedDriver?.destination

    fun togglePause() {
        isPaused = !isPaused
    }

    fun updatePaused(paused: Boolean) {
        isPaused = paused
    }

    fun cycleSpeedScale() {
        val scales = data.contract.simulation.speedScales
        if (scales.isEmpty()) return
        val current = scales.indexOf(speedScale)
        speedScale = scales[(current + 1) % scales.size]
    }

    fun updateSpeedScale(scale: Double) {
        if (data.contract.simulation.speedScales.contains(scale)) speedScale = scale
    }

    fun selectCar(id: String): Either<MapError, Int> =
        simulation.selectCar(id).map { index ->
            selectedIndex = index
            index
        }

    fun selectNearest(longitude: Double, latitude: Double): Either<MapError, Int> =
        simulation.nearestCar(longitude, latitude).map { index ->
            selectedIndex = index
            index
        }

    fun updateFollowing(following: Boolean) {
        isFollowing = following
    }

    /** Advance one tick (called at the contract tick rate while visible). */
    fun tick(dtFactor: Double = 1.0): String {
        if (!isPaused) simulation.tick(speedScale, dtFactor)
        return CarGeoJson.build(simulation, selectedIndex)
    }

    fun currentGeoJson(): String = CarGeoJson.build(simulation, selectedIndex)
}
