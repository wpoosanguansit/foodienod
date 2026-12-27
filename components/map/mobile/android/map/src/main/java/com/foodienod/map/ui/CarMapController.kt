package com.foodienod.map.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import android.os.SystemClock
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
    var isPopupOpen by mutableStateOf(true)
        private set
    private var popupOpenedAtMs by mutableStateOf(SystemClock.uptimeMillis())
    var selectedIndex by mutableStateOf(
        simulation.selectCar(data.contract.simulation.selectedCarId).fold({ 0 }, { it }),
    )
        private set

    /** Opacity from the 5 s auto fade after the popup opens. */
    val popupAutoAlpha: Float
        get() = ((POPUP_FADE_MS - (SystemClock.uptimeMillis() - popupOpenedAtMs)).toFloat() / POPUP_FADE_MS)
            .coerceIn(0f, 1f)
    val isPopupVisible: Boolean get() = isPopupOpen && popupAutoAlpha > 0f

    private fun openPopup() {
        popupOpenedAtMs = SystemClock.uptimeMillis()
        isPopupOpen = true
    }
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
            openPopup()
            index
        }

    fun selectNearest(longitude: Double, latitude: Double): Either<MapError, Int> =
        simulation.nearestCar(longitude, latitude).map { index ->
            selectedIndex = index
            openPopup()
            index
        }

    /** Tap on the map: tapping the selected car again closes its popup. */
    fun tapNearest(longitude: Double, latitude: Double): Either<MapError, Int> =
        simulation.nearestCar(longitude, latitude).map { index ->
            if (index == selectedIndex) {
                if (isPopupVisible) {
                    isPopupOpen = false
                } else {
                    openPopup()
                }
            } else {
                selectedIndex = index
                openPopup()
            }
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

    private companion object {
        const val POPUP_FADE_MS = 5000f
    }
}
