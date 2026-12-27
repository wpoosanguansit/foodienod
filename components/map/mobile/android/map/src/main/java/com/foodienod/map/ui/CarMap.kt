package com.foodienod.map.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.platform.LocalLifecycleOwner
import com.foodienod.map.core.MapData
import kotlinx.coroutines.delay
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.FeatureCollection

private const val CARS_SOURCE_ID = "foodienod-cars"
private const val FOLLOW_ZOOM = 15.0

private object MapLibreInitializer {
    private var initialized = false

    @Synchronized
    fun ensure(context: android.content.Context) {
        if (!initialized) {
            MapLibre.getInstance(context.applicationContext)
            initialized = true
        }
    }
}

private fun addCarLayers(style: Style, data: MapData) {
    val empty = FeatureCollection.fromFeatures(emptyArray())
    style.addSource(GeoJsonSource(CARS_SOURCE_ID, empty))
    val colors = data.contract.colors
    val rendering = data.contract.rendering
    val bands = listOf(
        Triple("fast", colors.fast, rendering.circleRadiusPx),
        Triple("medium", colors.medium, rendering.circleRadiusPx),
        Triple("slow", colors.slow, rendering.circleRadiusPx),
    )
    for ((band, color, radius) in bands) {
        val layer = CircleLayer("cars-$band", CARS_SOURCE_ID)
            .withFilter(
                Expression.all(
                    Expression.eq(Expression.get("band"), Expression.literal(band)),
                    Expression.eq(Expression.get("selected"), Expression.literal(false)),
                ),
            )
            .withProperties(
                PropertyFactory.circleRadius(radius),
                PropertyFactory.circleColor(color),
                PropertyFactory.circleStrokeWidth(rendering.strokeWidthPx),
                PropertyFactory.circleStrokeColor(colors.stroke),
            )
        style.addLayer(layer)
    }
    val selectedLayer = CircleLayer("cars-selected", CARS_SOURCE_ID)
        .withFilter(Expression.eq(Expression.get("selected"), Expression.literal(true)))
        .withProperties(
            PropertyFactory.circleRadius(rendering.selectedRadiusPx),
            PropertyFactory.circleColor(colors.selected),
            PropertyFactory.circleStrokeWidth(rendering.strokeWidthPx + 1f),
            PropertyFactory.circleStrokeColor(colors.stroke),
        )
    style.addLayer(selectedLayer)
}

/**
 * Live MapLibre + OpenFreeMap view with 1,000 moving cars, selection, follow,
 * pause and speed controls. Pauses automatically when hidden or off screen.
 */
@Composable
fun FoodienodCarMap(
    data: MapData,
    modifier: Modifier = Modifier,
    controller: CarMapController = remember(data) { CarMapController(data) },
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mapView = remember(context) {
        MapLibreInitializer.ensure(context)
        MapView(context)
    }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var loadedStyle by remember { mutableStateOf<Style?>(null) }
    var visible by remember { mutableStateOf(true) }

    DisposableEffect(lifecycleOwner, mapView) {
        var disposed = false
        var started = false
        var resumed = false
        var destroyed = false

        fun start() {
            if (!started && !destroyed) {
                mapView.onStart()
                started = true
            }
        }

        fun resume() {
            start()
            if (!resumed && !destroyed) {
                mapView.onResume()
                resumed = true
            }
        }

        mapView.onCreate(null)
        mapView.getMapAsync { instance ->
            if (disposed) return@getMapAsync
            map = instance
            instance.moveCamera(
                CameraUpdateFactory.newLatLngZoom(
                    LatLng(data.contract.center.latitude, data.contract.center.longitude),
                    data.contract.zoom,
                ),
            )
            instance.addOnMapClickListener { latLng ->
                controller.selectNearest(latLng.longitude, latLng.latitude)
                true
            }
            instance.setStyle(Style.Builder().fromUri(data.contract.styleUrl)) { style ->
                if (disposed) return@setStyle
                addCarLayers(style, data)
                loadedStyle = style
            }
        }

        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> start()
                Lifecycle.Event.ON_RESUME -> resume()
                Lifecycle.Event.ON_PAUSE -> if (resumed && !destroyed) {
                    mapView.onPause()
                    resumed = false
                }
                Lifecycle.Event.ON_STOP -> {
                    if (resumed && !destroyed) {
                        mapView.onPause()
                        resumed = false
                    }
                    if (started && !destroyed) {
                        mapView.onStop()
                        started = false
                    }
                }
                Lifecycle.Event.ON_DESTROY -> if (!destroyed) {
                    if (resumed) {
                        mapView.onPause()
                        resumed = false
                    }
                    if (started) {
                        mapView.onStop()
                        started = false
                    }
                    mapView.onDestroy()
                    destroyed = true
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) start()
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) resume()

        onDispose {
            disposed = true
            lifecycleOwner.lifecycle.removeObserver(observer)
            loadedStyle = null
            map = null
            if (resumed && !destroyed) {
                mapView.onPause()
                resumed = false
            }
            if (started && !destroyed) {
                mapView.onStop()
                started = false
            }
            if (!destroyed) {
                mapView.onDestroy()
                destroyed = true
            }
        }
    }

    // Push a frame when the style loads, the selection changes, or pause toggles.
    LaunchedEffect(loadedStyle, controller.selectedIndex, controller.isPaused) {
        val style = loadedStyle ?: return@LaunchedEffect
        style.getSourceAs<GeoJsonSource>(CARS_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(controller.currentGeoJson()))
    }

    // 20 Hz ticker while visible and not paused. Hidden views stop the loop.
    LaunchedEffect(visible, controller.isPaused, controller.speedScale, map, loadedStyle) {
        val mapInstance = map ?: return@LaunchedEffect
        val style = loadedStyle ?: return@LaunchedEffect
        val tickMs = (1000L / data.contract.simulation.tickHz).coerceAtLeast(10L)
        while (visible && !controller.isPaused) {
            val startedAt = System.nanoTime()
            val geojson = controller.tick()
            style.getSourceAs<GeoJsonSource>(CARS_SOURCE_ID)
                ?.setGeoJson(FeatureCollection.fromJson(geojson))
            if (controller.isFollowing) {
                val index = controller.selectedIndex
                mapInstance.animateCamera(
                    CameraUpdateFactory.newLatLngZoom(
                        LatLng(controller.simulation.lats[index], controller.simulation.lngs[index]),
                        FOLLOW_ZOOM,
                    ),
                    200,
                )
            }
            val elapsedMs = (System.nanoTime() - startedAt) / 1_000_000
            delay((tickMs - elapsedMs).coerceAtLeast(5L))
        }
    }

    Box(modifier = modifier.semantics { contentDescription = "Live map of 1,000 cars" }) {
        AndroidView(factory = { mapView }, modifier = Modifier.fillMaxSize())
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(12.dp)
                .background(Color.White.copy(alpha = 0.92f))
                .padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("${controller.simulation.carCount} cars · ${controller.selectedCarId}")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { controller.togglePause() }) {
                    Text(if (controller.isPaused) "Resume" else "Pause")
                }
                Button(onClick = { controller.cycleSpeedScale() }) {
                    Text("${controller.speedScale}×")
                }
                Button(onClick = { controller.updateFollowing(!controller.isFollowing) }) {
                    Text(if (controller.isFollowing) "Following" else "Follow")
                }
            }
        }
    }
}
