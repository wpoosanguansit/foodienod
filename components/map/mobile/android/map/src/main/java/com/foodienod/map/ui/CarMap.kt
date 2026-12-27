package com.foodienod.map.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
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
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AndroidColor
import android.graphics.Paint
import android.graphics.RectF
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.platform.LocalLifecycleOwner
import com.foodienod.map.core.CarGeoJson
import com.foodienod.map.core.MapData
import kotlinx.coroutines.delay
import java.util.Locale
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.FeatureCollection

private const val CARS_SOURCE_ID = "foodienod-cars"
private const val DESTINATION_SOURCE_ID = "foodienod-destination"
private const val DESTINATION_COLOR = "#6a1b9a"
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
    // Top-down car icons, rotated by heading like a ride-hailing map.
    style.addImage("car-fast", createCarBitmap(AndroidColor.parseColor(colors.fast), 42, false))
    style.addImage("car-medium", createCarBitmap(AndroidColor.parseColor(colors.medium), 42, false))
    style.addImage("car-slow", createCarBitmap(AndroidColor.parseColor(colors.slow), 42, false))
    style.addImage("car-selected", createCarBitmap(AndroidColor.parseColor(colors.selected), 58, true))
    for ((band, icon) in listOf("fast" to "car-fast", "medium" to "car-medium", "slow" to "car-slow")) {
        val layer = SymbolLayer("cars-$band", CARS_SOURCE_ID)
            .withFilter(
                Expression.all(
                    Expression.eq(Expression.get("band"), Expression.literal(band)),
                    Expression.eq(Expression.get("selected"), Expression.literal(false)),
                ),
            )
            .withProperties(
                PropertyFactory.iconImage(icon),
                PropertyFactory.iconRotate(Expression.get("heading")),
                PropertyFactory.iconRotationAlignment("map"),
                PropertyFactory.iconAllowOverlap(true),
                PropertyFactory.iconIgnorePlacement(true),
                PropertyFactory.iconSize(1.0f),
            )
        style.addLayer(layer)
    }
    val selectedLayer = SymbolLayer("cars-selected", CARS_SOURCE_ID)
        .withFilter(Expression.eq(Expression.get("selected"), Expression.literal(true)))
        .withProperties(
            PropertyFactory.iconImage("car-selected"),
            PropertyFactory.iconRotate(Expression.get("heading")),
            PropertyFactory.iconRotationAlignment("map"),
            PropertyFactory.iconAllowOverlap(true),
            PropertyFactory.iconIgnorePlacement(true),
            PropertyFactory.iconSize(1.0f),
        )
    style.addLayer(selectedLayer)

    // Purple pin for the selected driver's self-reported destination.
    style.addSource(GeoJsonSource(DESTINATION_SOURCE_ID, empty))
    val destinationLayer = CircleLayer("destination-marker", DESTINATION_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(8f),
            PropertyFactory.circleColor(DESTINATION_COLOR),
            PropertyFactory.circleStrokeWidth(2f),
            PropertyFactory.circleStrokeColor(colors.stroke),
        )
    style.addLayer(destinationLayer)
}

/** Draws a top-down car that points north; MapLibre rotates it by heading. */
private fun createCarBitmap(color: Int, sizePx: Int, selected: Boolean): Bitmap {
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val cx = sizePx / 2f
    val cy = sizePx / 2f
    val bodyW = sizePx * 0.46f
    val bodyH = sizePx * 0.82f
    val rect = RectF(cx - bodyW / 2f, cy - bodyH / 2f, cx + bodyW / 2f, cy + bodyH / 2f)
    val radius = sizePx * 0.2f
    paint.style = Paint.Style.FILL
    paint.color = color
    canvas.drawRoundRect(rect, radius, radius, paint)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = if (selected) 2.5f else 1.5f
    paint.color = if (selected) AndroidColor.rgb(20, 20, 20) else AndroidColor.WHITE
    canvas.drawRoundRect(rect, radius, radius, paint)
    paint.style = Paint.Style.FILL
    paint.color = AndroidColor.argb(200, 16, 28, 40)
    val winW = bodyW * 0.64f
    canvas.drawRoundRect(
        RectF(cx - winW / 2f, cy - bodyH * 0.22f, cx + winW / 2f, cy - bodyH * 0.22f + bodyH * 0.2f),
        radius * 0.4f,
        radius * 0.4f,
        paint,
    )
    canvas.drawRoundRect(
        RectF(cx - winW / 2f, cy + bodyH * 0.08f, cx + winW / 2f, cy + bodyH * 0.08f + bodyH * 0.16f),
        radius * 0.35f,
        radius * 0.35f,
        paint,
    )
    paint.color = AndroidColor.argb(64, 255, 255, 255)
    canvas.drawRoundRect(
        RectF(cx - bodyW * 0.18f, cy - bodyH * 0.01f, cx + bodyW * 0.18f, cy + bodyH * 0.07f),
        radius * 0.3f,
        radius * 0.3f,
        paint,
    )
    return bitmap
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
    val density = LocalDensity.current.density
    var popupX by remember { mutableStateOf(0f) }
    var popupY by remember { mutableStateOf(0f) }
    var popupWidth by remember { mutableStateOf(0) }
    var popupHeight by remember { mutableStateOf(0) }
    var popupAlpha by remember { mutableStateOf(0f) }
    var popupAutoAlpha by remember { mutableStateOf(1f) }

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
                controller.tapNearest(latLng.longitude, latLng.latitude)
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
        style.getSourceAs<GeoJsonSource>(DESTINATION_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(CarGeoJson.buildDestination(controller.selectedDestination)))
    }

    // Track the selected car on screen so its info popup follows it and fades
    // gradually as the car approaches the edge of the map.
    LaunchedEffect(map, loadedStyle, controller.selectedIndex) {
        val mapInstance = map ?: return@LaunchedEffect
        while (true) {
            val index = controller.selectedIndex
            val screen = mapInstance.projection.toScreenLocation(
                LatLng(controller.simulation.lats[index], controller.simulation.lngs[index]),
            )
            popupX = screen.x.toFloat()
            popupY = screen.y.toFloat()
            val width = mapInstance.width.toFloat()
            val height = mapInstance.height.toFloat()
            val auto = controller.popupAutoAlpha
            popupAutoAlpha = auto
            if (width > 0f && height > 0f) {
                val edge = minOf(screen.x.toFloat(), width - screen.x, screen.y.toFloat(), height - screen.y)
                val edgeAlpha = ((edge - 40f * density) / (80f * density)).coerceIn(0f, 1f)
                popupAlpha = minOf(edgeAlpha, auto)
            }
            delay(50L)
        }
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
        val driver = controller.selectedDriver
        if (driver != null && controller.isPopupOpen && popupAutoAlpha > 0f) {
            Column(
                modifier = Modifier
                    .semantics { contentDescription = "Driver popup" }
                    .align(Alignment.TopStart)
                    .offset {
                        IntOffset(
                            (popupX - popupWidth / 2f).roundToInt(),
                            (popupY - popupHeight - 14f * density).roundToInt(),
                        )
                    }
                    .alpha(popupAlpha)
                    .onSizeChanged {
                        popupWidth = it.width
                        popupHeight = it.height
                    }
                    .background(Color.White.copy(alpha = 0.95f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            ) {
                Text(
                    "${driver.name} · ★ ${String.format(Locale.US, "%.2f", driver.rating)}",
                    fontWeight = FontWeight.SemiBold,
                )
                Text("${driver.vehicle} · ${driver.trips} trips", style = MaterialTheme.typography.bodySmall)
                val destination = driver.destination
                if (destination != null) {
                    Text(
                        "Heading to ${destination.name}",
                        color = Color(0xFF4A148C),
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.bodySmall,
                    )
                } else {
                    Text("No destination reported", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Column(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(12.dp)
                .background(Color.White.copy(alpha = 0.92f), RoundedCornerShape(12.dp))
                .padding(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Button(
                onClick = { map?.animateCamera(CameraUpdateFactory.zoomIn(), 250) },
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                modifier = Modifier.semantics { contentDescription = "Zoom in" },
            ) { Text("+") }
            Button(
                onClick = { map?.animateCamera(CameraUpdateFactory.zoomOut(), 250) },
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                modifier = Modifier.semantics { contentDescription = "Zoom out" },
            ) { Text("−") }
        }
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
