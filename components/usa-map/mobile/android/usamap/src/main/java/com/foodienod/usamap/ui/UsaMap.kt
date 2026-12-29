package com.foodienod.usamap.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.graphics.RectF
import android.graphics.Typeface
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Bundle
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.credentials.CredentialManager
import androidx.credentials.CreatePasswordRequest
import androidx.credentials.exceptions.CreateCredentialException
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.foodienod.usamap.core.BoardPost
import com.foodienod.usamap.core.FreenetTransport
import com.foodienod.usamap.core.LatLng
import com.foodienod.usamap.core.PostKind
import com.foodienod.usamap.core.PostVisibility
import com.foodienod.usamap.core.RelayFreenetTransport
import com.foodienod.usamap.core.SampleBoard
import com.foodienod.usamap.core.UsaData
import com.foodienod.usamap.core.UsaRules
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng as MapLibreLatLng
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonOptions
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.FeatureCollection

private const val PLACES_SOURCE_ID = "usa-places"
private const val USER_SOURCE_ID = "usa-user"
private const val BOARD_PINS_SOURCE_ID = "usa-board-pins"
private const val SAMPLE_VIEW_SOURCE_ID = "usa-sample-view"
private const val PLACES_COLOR = "#c2410c"
private const val USER_COLOR = "#2563eb"
private const val SAMPLE_COLOR = "#0d9488"
private const val LOCATION_PIN_COLOR = "#f59e0b"
private const val PIN_ICON_PREFIX = "usa-board-pin-"

private object UsaMapLibreInitializer {
    private var initialized = false

    @Synchronized
    fun ensure(context: Context) {
        if (!initialized) {
            MapLibre.getInstance(context.applicationContext)
            initialized = true
        }
    }
}

private fun placesGeoJson(data: UsaData): String {
    val features = JSONArray()
    for (place in data.places) {
        features.put(
            JSONObject()
                .put("type", "Feature")
                .put(
                    "properties",
                    JSONObject()
                        .put("id", place.id)
                        .put("name", place.name)
                        .put("category", place.category)
                        .put("kind", "place"),
                )
                .put(
                    "geometry",
                    JSONObject()
                        .put("type", "Point")
                        .put("coordinates", JSONArray().put(place.lng).put(place.lat)),
                ),
        )
    }
    return JSONObject().put("type", "FeatureCollection").put("features", features).toString()
}

private fun boardPinIconId(kind: String, count: Int): String =
    PIN_ICON_PREFIX + kind + "-" + UsaRules.recentMessageBadge(count)

/** Draws the message-board pin icon with the recent-message badge, like the web canvas. */
private fun boardPinBitmap(kind: String, count: Int): Bitmap {
    val size = 108
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val fillColor = if (kind == "location") 0xFFF59E0B.toInt() else 0xFF0D9488.toInt()
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fillColor }
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFFFFFFF.toInt()
        style = Paint.Style.STROKE
        strokeWidth = 6f
        strokeJoin = Paint.Join.ROUND
    }
    val body = RectF(8f, 10f, 96f, 72f)
    canvas.drawRoundRect(body, 16f, 16f, fill)
    canvas.drawRoundRect(body, 16f, 16f, stroke)
    val tail = Path().apply {
        moveTo(26f, 70f)
        lineTo(24f, 102f)
        lineTo(52f, 72f)
        close()
    }
    canvas.drawPath(tail, fill)
    canvas.drawPath(tail, stroke)
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFFFFFFF.toInt()
        strokeWidth = 6f
        strokeCap = Paint.Cap.ROUND
    }
    for (y in listOf(24f, 38f, 52f)) canvas.drawLine(26f, y, 78f, y, line)
    val badge = UsaRules.recentMessageBadge(count)
    if (badge != "0") {
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFFFFFFFF.toInt()
            textSize = 28f
            textAlign = Paint.Align.CENTER
            typeface = Typeface.DEFAULT_BOLD
        }
        val width = if (badge.length == 1) 44f else 28f + badge.length * 15f
        val cx = size - width / 2f - 2f
        val cy = 22f
        val badgeRect = RectF(cx - width / 2f, cy - 22f, cx + width / 2f, cy + 22f)
        canvas.drawRoundRect(badgeRect, 22f, 22f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFDC2626.toInt() })
        canvas.drawRoundRect(
            badgeRect,
            22f,
            22f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = 0xFFFFFFFF.toInt()
                style = Paint.Style.STROKE
                strokeWidth = 4f
            },
        )
        val metrics = text.fontMetrics
        canvas.drawText(badge, cx, cy - (metrics.ascent + metrics.descent) / 2f, text)
    }
    return bitmap
}

/**
 * Features for the message-board pins (six sample boards and the user's board).
 * The count is the number of recent messages on that board. Also returns the
 * icon names that must exist in the style before the data is set.
 */
private fun boardPinFeatures(
    data: UsaData,
    boardId: String,
    boardCenter: LatLng?,
    boardCount: Int,
    viewedBoard: SampleBoard?,
    viewedCount: Int,
): Pair<String, Set<String>> {
    val features = JSONArray()
    val icons = mutableSetOf<String>()
    fun add(id: String, idForBoard: String, kind: String, name: String, lng: Double, lat: Double, count: Int) {
        val icon = boardPinIconId(kind, count)
        icons.add(icon)
        features.put(
            JSONObject()
                .put("type", "Feature")
                .put(
                    "properties",
                    JSONObject()
                        .put("id", id)
                        .put("boardId", idForBoard)
                        .put("kind", kind)
                        .put("name", name)
                        .put("count", count)
                        .put("icon", icon),
                )
                .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(lng).put(lat))),
        )
    }
    for (board in data.sampleBoards) {
        val count = if (viewedBoard?.id == board.id && viewedCount > 0) viewedCount else UsaRules.sampleBoardPosts(board).size
        add(board.id, board.boardId, "sample", board.name, board.center.lng, board.center.lat, count)
    }
    if (boardCenter != null && boardId.isNotEmpty()) {
        add("own", boardId, "location", "Your location board", boardCenter.lng, boardCenter.lat, boardCount)
    }
    val json = JSONObject().put("type", "FeatureCollection").put("features", features).toString()
    return json to icons
}

private fun pointGeoJson(lng: Double?, lat: Double?, kind: String): String {
    val features = JSONArray()
    if (lng != null && lat != null) {
        features.put(
            JSONObject()
                .put("type", "Feature")
                .put("properties", JSONObject().put("kind", kind))
                .put(
                    "geometry",
                    JSONObject().put("type", "Point").put("coordinates", JSONArray().put(lng).put(lat)),
                ),
        )
    }
    return JSONObject().put("type", "FeatureCollection").put("features", features).toString()
}

private fun addUsaLayers(style: Style, data: UsaData) {
    val empty = FeatureCollection.fromJson("{\"type\":\"FeatureCollection\",\"features\":[]}")
    style.addSource(GeoJsonSource(PLACES_SOURCE_ID, FeatureCollection.fromJson(placesGeoJson(data))))
    val placesLayer = CircleLayer("usa-places-layer", PLACES_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(7f),
            PropertyFactory.circleColor(PLACES_COLOR),
            PropertyFactory.circleStrokeWidth(2f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(placesLayer)

    // Message-board pins for sample boards and the user's board, clustered when
    // close together at low zoom. Each pin shows its recent-message count.
    val pinsOptions = GeoJsonOptions()
        .withCluster(true)
        .withClusterRadius(UsaRules.BOARD_PIN_CLUSTER_RADIUS)
        .withClusterMaxZoom(UsaRules.BOARD_PIN_CLUSTER_MAX_ZOOM)
    style.addSource(GeoJsonSource(BOARD_PINS_SOURCE_ID, empty, pinsOptions))
    val clusterLayer = CircleLayer("usa-board-clusters-layer", BOARD_PINS_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(22f),
            PropertyFactory.circleColor("#0f766e"),
            PropertyFactory.circleOpacity(0.95f),
            PropertyFactory.circleStrokeWidth(2.5f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
        .withFilter(Expression.has("point_count"))
    style.addLayer(clusterLayer)
    val clusterText = SymbolLayer("usa-board-clusters-text", BOARD_PINS_SOURCE_ID)
        .withProperties(
            PropertyFactory.textField(Expression.get("point_count_abbreviated")),
            PropertyFactory.textFont(arrayOf("Noto Sans Regular")),
            PropertyFactory.textSize(13f),
            PropertyFactory.textColor("#ffffff"),
            PropertyFactory.textAllowOverlap(true),
            PropertyFactory.textIgnorePlacement(true),
        )
        .withFilter(Expression.has("point_count"))
    style.addLayer(clusterText)
    val pinsLayer = SymbolLayer("usa-board-pins-layer", BOARD_PINS_SOURCE_ID)
        .withProperties(
            PropertyFactory.iconImage(Expression.get("icon")),
            PropertyFactory.iconAllowOverlap(true),
            PropertyFactory.iconIgnorePlacement(true),
        )
        .withFilter(Expression.not(Expression.has("point_count")))
    style.addLayer(pinsLayer)

    style.addSource(GeoJsonSource(USER_SOURCE_ID, empty))
    val userLayer = CircleLayer("usa-user-layer", USER_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(9f),
            PropertyFactory.circleColor(USER_COLOR),
            PropertyFactory.circleStrokeWidth(3f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(userLayer)

    style.addSource(GeoJsonSource(SAMPLE_VIEW_SOURCE_ID, empty))
    val sampleViewLayer = CircleLayer("usa-sample-view-layer", SAMPLE_VIEW_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(22f),
            PropertyFactory.circleColor(SAMPLE_COLOR),
            PropertyFactory.circleOpacity(0.22f),
            PropertyFactory.circleStrokeWidth(3f),
            PropertyFactory.circleStrokeColor(SAMPLE_COLOR),
        )
    style.addLayer(sampleViewLayer)
}

/** Ready-to-use USA map with current location, drill-down, restaurant pins, and boards. */
/** Keeps the mailbox key and wallet id across app restarts. */
class AndroidMailboxKeyStore(context: Context) : MailboxKeyStore {
    private val prefs = context.getSharedPreferences("foodienod_usa_mailbox", Context.MODE_PRIVATE)
    override fun get(key: String): String? = prefs.getString(key, null)
    override fun put(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/** Offer the mailbox key to Google Password Manager (Android's password and passkey wallet). */
private fun saveMailboxKeyToPasswordManager(context: Context, state: UsaMapState) {
    val json = state.mailboxKeyExportJson()
    if (json == null) {
        state.setMailboxStatusMessage("Create your mailbox key first.")
        return
    }
    val activity = context.findActivity()
    if (activity == null) {
        state.setMailboxStatusMessage("Open the app window to save the key to Google Password Manager.")
        return
    }
    val publicKey = state.mailboxOwnerKey ?: ""
    CoroutineScope(Dispatchers.Main).launch {
        try {
            val manager = CredentialManager.create(activity)
            manager.createCredential(
                activity,
                CreatePasswordRequest(id = "Foodienod mailbox $publicKey", password = json),
            )
            state.setMailboxStatusMessage("Key offered to Google Password Manager.")
        } catch (_: CreateCredentialException) {
            state.setMailboxStatusMessage("Could not save the key to Google Password Manager.")
        } catch (_: Exception) {
            state.setMailboxStatusMessage("Could not save the key to Google Password Manager.")
        }
    }
}

private fun mailboxWhen(timestamp: Long): String =
    java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date(timestamp)) + " UTC"

@Composable
fun FoodienodUsaMap(
    data: UsaData,
    modifier: Modifier = Modifier,
    relayBaseUrl: String = "",
    transport: FreenetTransport = remember(data, relayBaseUrl) {
        RelayFreenetTransport(
            baseUrl = if (relayBaseUrl.isBlank()) "http://10.0.2.2:4173" else relayBaseUrl,
            contract = data.contract,
        )
    },
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val state = remember(data, transport) { UsaMapState(data, transport, scope, AndroidMailboxKeyStore(context)) }
    val mapView = remember(context) {
        UsaMapLibreInitializer.ensure(context)
        MapView(context)
    }
    var map by remember { mutableStateOf<org.maplibre.android.maps.MapLibreMap?>(null) }
    var style by remember { mutableStateOf<Style?>(null) }
    val pinImages = remember { mutableSetOf<String>() }
    var showMore by remember { mutableStateOf(false) }

    val locationManager = remember {
        context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    }

    fun hasLocationPermission(): Boolean =
        context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    fun readBestLocation() {
        if (!hasLocationPermission()) {
            state.locateFailure("Location permission was not given. Showing the USA.")
            return
        }
        var best: Location? = null
        for (provider in listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER,
        )) {
            try {
                val found = locationManager.getLastKnownLocation(provider)
                if (found != null && (best == null || found.time > best.time)) best = found
            } catch (_: SecurityException) {
            } catch (_: Exception) {
            }
        }
        if (best != null) state.setLocation(best.longitude, best.latitude)
    }

    fun requestFreshLocation() {
        if (!hasLocationPermission()) {
            state.locateFailure("Location permission was not given. Showing the USA.")
            return
        }
        try {
            // Ask every enabled provider once and keep the first fix. On phones the
            // network provider often answers first; on emulators and outdoors GPS does.
            val providers = listOf(
                LocationManager.GPS_PROVIDER,
                LocationManager.NETWORK_PROVIDER,
            ).filter { locationManager.isProviderEnabled(it) }
            if (providers.isEmpty()) {
                state.locateFailure("Location is off. Showing the USA.")
                return
            }
            val listener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    state.setLocation(location.longitude, location.latitude)
                }

                @Deprecated("Deprecated in Java")
                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

                override fun onProviderEnabled(provider: String) {}

                override fun onProviderDisabled(provider: String) {}
            }
            for (provider in providers) {
                locationManager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
            }
        } catch (_: SecurityException) {
            state.locateFailure("Location permission was not given. Showing the USA.")
        } catch (_: Exception) {
            state.locateFailure("Location is not available. Showing the USA.")
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        if (grants.values.any { it }) readBestLocation()
        else state.locateFailure("Location permission was not given. Showing the USA.")
    }

    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            try {
                val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes == null) state.status = "Could not read that file."
                else state.attachMedia(bytes, mime)
            } catch (_: Exception) {
                state.status = "Could not read that file."
            }
        }
    }

    val mailboxPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            try {
                val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes == null) state.mailboxStatus = "Could not read that file."
                else state.attachMailboxMedia(bytes, mime)
            } catch (_: Exception) {
                state.mailboxStatus = "Could not read that file."
            }
        }
    }

    // Default view: request the user's current location once, else show the USA.
    LaunchedEffect(Unit) {
        if (hasLocationPermission()) requestFreshLocation()
        else permissionLauncher.launch(
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
        )
    }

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
            val view = UsaRules.initialView(state.userLocation, data.contract)
            instance.moveCamera(
                CameraUpdateFactory.newLatLngZoom(MapLibreLatLng(view.centerLat, view.centerLng), view.zoom),
            )
            instance.addOnMapClickListener { point ->
                val screen = instance.projection.toScreenLocation(point)
                val hits = instance.queryRenderedFeatures(
                    PointF(screen.x, screen.y),
                    "usa-board-clusters-layer",
                    "usa-board-clusters-text",
                    "usa-board-pins-layer",
                )
                val cluster = hits.firstOrNull { it.hasProperty("point_count") }
                if (cluster != null) {
                    val zoom = instance.cameraPosition.zoom
                    instance.animateCamera(
                        CameraUpdateFactory.newLatLngZoom(point, UsaRules.clampZoom(zoom + 2.0, data.contract)),
                        300,
                    )
                    return@addOnMapClickListener true
                }
                val pin = hits.firstOrNull { it.hasProperty("kind") && it.hasProperty("id") }
                if (pin != null) {
                    when (pin.getStringProperty("kind")) {
                        "sample" -> state.selectSampleBoard(pin.getStringProperty("id") ?: "")
                        "location" -> state.openOwnBoard()
                    }
                    return@addOnMapClickListener true
                }
                state.onMapTap(point.longitude, point.latitude)
                true
            }
            instance.addOnCameraIdleListener {
                map?.cameraPosition?.zoom?.let { state.onCameraIdle(it.toDouble()) }
            }
            instance.setStyle(Style.Builder().fromUri(data.contract.provider.styleUrl)) { loaded ->
                if (disposed) return@setStyle
                addUsaLayers(loaded, data)
                style = loaded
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
            style = null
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

    // Draw the user marker, the message-board pins, and the viewed-board highlight.
    LaunchedEffect(style, state.userLocation, state.boardId, state.boardCenter, state.posts.size, state.viewedBoard?.id, state.viewedPosts.size) {
        val loaded = style ?: return@LaunchedEffect
        val user = state.userLocation
        loaded.getSourceAs<GeoJsonSource>(USER_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(pointGeoJson(user?.lng, user?.lat, "user")))
        val pins = boardPinFeatures(data, state.boardId, state.boardCenter, state.posts.size, state.viewedBoard, state.viewedPosts.size)
        for (icon in pins.second) {
            if (pinImages.add(icon)) {
                val kind = if (icon.startsWith(PIN_ICON_PREFIX + "location-")) "location" else "sample"
                val badge = icon.substringAfterLast("-")
                val count = if (badge == "99+") 100 else (badge.toIntOrNull() ?: 0)
                loaded.addImage(icon, boardPinBitmap(kind, count))
            }
        }
        loaded.getSourceAs<GeoJsonSource>(BOARD_PINS_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(pins.first))
        val viewed = state.viewedSample?.center
        loaded.getSourceAs<GeoJsonSource>(SAMPLE_VIEW_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(pointGeoJson(viewed?.lng, viewed?.lat, "sample-view")))
    }

    // Apply camera commands: location, USA reset, search results, addresses.
    LaunchedEffect(state.cameraCommand) {
        val command = state.cameraCommand ?: return@LaunchedEffect
        map?.animateCamera(
            CameraUpdateFactory.newLatLngZoom(MapLibreLatLng(command.lat, command.lng), command.zoom),
            300,
        )
    }

    var panelOpen by remember { mutableStateOf(false) }
    LaunchedEffect(state.panelRequest) {
        if (state.panelRequest > 0) panelOpen = true
    }

    // Full-screen map; the top bar and the board panel float over it.
    Box(modifier = modifier.fillMaxSize()) {
        AndroidView(factory = { mapView }, modifier = Modifier.fillMaxSize())

        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .padding(8.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xF2FFFFFF), RoundedCornerShape(16.dp))
                    .padding(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(state.breadcrumb, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, maxLines = 2)
                    Button(onClick = { state.showCountry() }) { Text("USA") }
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    OutlinedTextField(
                        value = state.query,
                        onValueChange = { state.query = it },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        placeholder = { Text("Restaurant, city, or address") },
                    )
                    Button(onClick = { state.runSearch() }) { Text("Search") }
                }
                if (state.results.isNotEmpty()) {
                    for (result in state.results.take(4)) {
                        Button(onClick = { state.selectResult(result) }, modifier = Modifier.fillMaxWidth()) {
                            Text("Show this address: ${result.label}", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                Button(
                    onClick = {
                        if (hasLocationPermission()) requestFreshLocation()
                        else permissionLauncher.launch(
                            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                        )
                    },
                ) { Text("Use my location") }
            }
        }

        Column(
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 230.dp, end = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Button(onClick = { map?.animateCamera(CameraUpdateFactory.zoomIn(), 250) }) { Text("+") }
            Button(onClick = { map?.animateCamera(CameraUpdateFactory.zoomOut(), 250) }) { Text("−") }
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(8.dp)
                .background(Color(0xF5FFFFFF), RoundedCornerShape(18.dp))
                .padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            val sample = state.viewedSample
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    when {
                        sample != null -> "${sample.name} board · ${state.viewedPosts.size} posts"
                        state.boardId.isNotEmpty() -> "Your location board · ${state.posts.size} posts"
                        else -> "USA map"
                    },
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                )
                Button(onClick = { panelOpen = !panelOpen }) { Text(if (panelOpen) "Hide board" else "Show board") }
            }
            Text(
                state.notice.ifEmpty { "Tap a message-board pin on the map to open its board." },
                style = MaterialTheme.typography.bodySmall,
                maxLines = 2,
            )
            if (panelOpen) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 330.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Button(onClick = { state.selectPanelTab("board") }) {
                            Text(if (state.panelTab == "board") "Board ✓" else "Board", style = MaterialTheme.typography.bodySmall)
                        }
                        Button(onClick = { state.selectPanelTab("mailboxes") }) {
                            Text("Mailboxes (${state.mailboxes.size})", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    if (state.panelTab == "mailboxes") {
                        MailboxPanel(
                            data = data,
                            state = state,
                            onPickImage = { mailboxPicker.launch(arrayOf("image/*")) },
                            onPickVideo = { mailboxPicker.launch(arrayOf("video/*")) },
                        )
                    } else if (sample != null) {
                        Text(
                            "${sample.name} board — ${sample.address} · ${sample.boardId}",
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0xFFF0FDFA), RoundedCornerShape(12.dp))
                                .padding(8.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                "How to add a simple post to this board",
                                fontWeight = FontWeight.SemiBold,
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFF115E59),
                            )
                            Text(state.sampleGuide, style = MaterialTheme.typography.bodySmall, color = Color(0xFF134E4A))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Button(onClick = { state.closeSampleBoard() }) { Text("Back to my board") }
                            Button(onClick = { state.moveCamera(sample.center.lng, sample.center.lat, data.contract.view.locationZoom) }) {
                                Text("Show on map")
                            }
                        }
                        for (post in state.viewedPosts) {
                            PostCard(post = post, state = state)
                        }
                    } else if (state.panelTab != "mailboxes") {
            if (state.boardId.isNotEmpty()) {
                Text("Your location board: ${state.boardId}", fontWeight = FontWeight.SemiBold)
                Text(
                    "${state.posts.size} posts · one board per map cell (${data.contract.board.cellDegrees}°).",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Text(state.boardRule, style = MaterialTheme.typography.bodySmall)
            if (!state.canPost && state.boardId.isEmpty()) {
                Text("Allow location to post to the board where you are.", style = MaterialTheme.typography.bodySmall)
            }

            // Easy way to leave a message: one box and a Send button.
            if (state.canPost) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = state.quickText,
                        onValueChange = { if (it.length <= data.contract.board.maxTextLength) state.quickText = it },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        placeholder = { Text("Leave a message on this board…") },
                    )
                    Button(onClick = { state.quickPost() }, enabled = !state.posting && state.quickText.isNotBlank()) {
                        Text("Send")
                    }
                }
            } else if (state.boardId.isNotEmpty()) {
                Text("Move inside the cell to leave a message here.", style = MaterialTheme.typography.bodySmall)
            }
            if (state.status.isNotEmpty()) {
                Text(state.status, style = MaterialTheme.typography.bodySmall)
            }

            for (post in state.posts) {
                PostCard(post = post, state = state)
            }

            Button(onClick = { showMore = !showMore }) {
                Text(
                    if (showMore) "Hide more options" else "More options: photo, video, or sealed post",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            if (showMore) {
            Text("Post to this board", fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (kind in PostKind.entries) {
                    Button(onClick = {
                        state.draftKind = kind
                        if (kind != PostKind.NOTE && state.draftMedia?.let { UsaRules.postKindForMime(it.mime, data.contract) } != kind) {
                            state.clearMedia()
                        }
                    }) {
                        Text(
                            when (kind) {
                                PostKind.NOTE -> "Note"
                                PostKind.SNAPSHOT -> "Snapshot"
                                PostKind.VIDEO -> "Video"
                            } + if (state.draftKind == kind) " ✓" else "",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
            if (state.draftKind == PostKind.NOTE) {
                OutlinedTextField(
                    value = state.draftText,
                    onValueChange = { if (it.length <= data.contract.board.maxTextLength) state.draftText = it },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("What should people nearby know?") },
                )
            } else {
                OutlinedTextField(
                    value = state.draftText,
                    onValueChange = { if (it.length <= data.contract.board.maxTextLength) state.draftText = it },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("Caption (optional)") },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    val mediaKind = if (state.draftKind == PostKind.SNAPSHOT) "image/*" else "video/*"
                    Button(onClick = { mediaPicker.launch(arrayOf(mediaKind)) }) {
                        Text(if (state.draftKind == PostKind.SNAPSHOT) "Choose snapshot" else "Choose video")
                    }
                    state.draftMedia?.let { media ->
                        Text("${media.size / 1024} KB ${media.mime}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Button(onClick = { state.draftVisibility = PostVisibility.PUBLIC }) {
                    Text("Public" + if (state.draftVisibility == PostVisibility.PUBLIC) " ✓" else "", style = MaterialTheme.typography.bodySmall)
                }
                Button(onClick = { state.draftVisibility = PostVisibility.ZK }) {
                    Text("Zero-knowledge" + if (state.draftVisibility == PostVisibility.ZK) " ✓" else "", style = MaterialTheme.typography.bodySmall)
                }
            }
            Text(
                if (state.draftVisibility == PostVisibility.ZK) {
                    "Sealed on your device. Only people with the passphrase can open it."
                } else {
                    "Public. Stored as plaintext on the board, shared over Freenet."
                },
                style = MaterialTheme.typography.bodySmall,
            )
            if (state.draftVisibility == PostVisibility.ZK) {
                OutlinedTextField(
                    value = state.draftPassphrase,
                    onValueChange = { state.draftPassphrase = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    placeholder = { Text("Passphrase for zero-knowledge (8+ characters)") },
                )
                OutlinedTextField(
                    value = state.openPassphrase,
                    onValueChange = { state.openPassphrase = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    placeholder = { Text("Passphrase to open sealed posts on this board") },
                )
            }
            Button(onClick = { state.publish() }, enabled = !state.posting) {
                Text(if (state.posting) "Posting…" else "Post to my board")
            }
            }
                    }
                }
            }
        }
    }
}

@Composable
private fun PostCard(post: BoardPost, state: UsaMapState) {
    val opened = state.opened[post.id]
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(
            if (post.visibility == PostVisibility.ZK) "Zero-knowledge" else "Public",
            fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.bodySmall,
        )
        if (post.visibility == PostVisibility.PUBLIC) {
            val label = when (post.kind ?: PostKind.NOTE) {
                PostKind.NOTE -> "Note"
                PostKind.SNAPSHOT -> "Snapshot"
                PostKind.VIDEO -> "Video"
            }
            val body = when {
                post.text.isNotEmpty() -> post.text
                post.media != null -> "(media ${post.media.size / 1024} KB)"
                else -> ""
            }
            Text("$label · $body", style = MaterialTheme.typography.bodySmall)
        } else if (opened != null) {
            Text(opened.text.ifEmpty { "(no note)" }, style = MaterialTheme.typography.bodySmall)
            val mediaBytes = opened.mediaBytes
            if (mediaBytes != null) {
                if (opened.kind == PostKind.SNAPSHOT) {
                    val bitmap = remember(mediaBytes) { BitmapFactory.decodeByteArray(mediaBytes, 0, mediaBytes.size) }
                    if (bitmap != null) {
                        Image(
                            bitmap = bitmap.asImageBitmap(),
                            contentDescription = "Opened sealed snapshot",
                            modifier = Modifier.height(160.dp),
                        )
                    }
                } else {
                    Text("Video opened (${mediaBytes.size / 1024} KB)", style = MaterialTheme.typography.bodySmall)
                }
            }
        } else {
            Text("Sealed on the device. Enter the board passphrase to open it.", style = MaterialTheme.typography.bodySmall)
            Button(onClick = { state.openPost(post) }, enabled = state.openingPostId != post.id) {
                Text(if (state.openingPostId == post.id) "Opening…" else "Open sealed post")
            }
        }
    }
}

@Composable
private fun MailboxPanel(
    data: UsaData,
    state: UsaMapState,
    onPickImage: () -> Unit,
    onPickVideo: () -> Unit,
) {
    val context = LocalContext.current
    val cfg = data.contract.mailbox
    val price = UsaRules.formatMicros(cfg.priceMicros, cfg.currency)
    val target = state.mailboxTargetBoard
    if (target.isEmpty()) {
        Text("Allow location first to find this tile and its mailboxes.", style = MaterialTheme.typography.bodySmall)
        return
    }
    val opened = state.openedMailbox
    if (opened == null) {
        Text("Mailboxes on this tile · $target", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(
            value = state.mailboxName,
            onValueChange = { if (it.length <= cfg.maxNameLength) state.mailboxName = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = { Text("New mailbox name (e.g. Sam’s tips)") },
        )
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(onClick = { state.createMailbox() }, enabled = !state.mailboxPosting) {
                Text("Create & pay $price", style = MaterialTheme.typography.bodySmall)
            }
            state.mailboxWallet?.let { wallet ->
                Text(
                    "Wallet: ${UsaRules.formatMicros(wallet.balanceMicros, wallet.currency)}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        state.mailboxWallet?.let { wallet ->
            val funding = wallet.funding
            Text(
                if (funding.real) "Real payments via ${funding.label}." else funding.label,
                style = MaterialTheme.typography.bodySmall,
            )
            if (funding.topUpOptions.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    for (option in funding.topUpOptions) {
                        Button(
                            onClick = {
                                state.topUpWallet(option.amountMicros) { url ->
                                    try {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                    } catch (_: Exception) {
                                        state.mailboxStatus = "Could not open the browser for payment."
                                    }
                                }
                            },
                            enabled = !state.mailboxPosting,
                        ) { Text("Add ${option.label}", style = MaterialTheme.typography.bodySmall) }
                    }
                }
            }
        }
        if (state.mailboxOwnerKey != null) {
            Button(
                onClick = { saveMailboxKeyToPasswordManager(context, state) },
                enabled = !state.mailboxPosting,
            ) { Text("Save key to Google Password Manager", style = MaterialTheme.typography.bodySmall) }
        }
        Text(
            "A mailbox costs $price / ${cfg.periodDays} days from your wallet and must be renewed to stay active. Step 1: press an Add button to add funds. Step 2: press Create & pay to take $price from your wallet. Anyone within ${data.contract.board.radiusMeters.toInt()} m of this tile can leave an encrypted text, image, or video for its owner.",
            style = MaterialTheme.typography.bodySmall,
        )
        if (state.mailboxStatus.isNotEmpty()) Text(state.mailboxStatus, style = MaterialTheme.typography.bodySmall)
        if (state.mailboxes.isEmpty()) {
            Text("No mailboxes on this tile yet. Create the first one.", style = MaterialTheme.typography.bodySmall)
        }
        for (box in state.mailboxes) {
            val mine = state.mailboxOwnerKey != null && box.ownerKey == state.mailboxOwnerKey
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(if (mine) Color(0xFFFFFBF1) else Color(0xFFFFFFFF), RoundedCornerShape(10.dp))
                    .padding(6.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    box.name + (if (box.active) " · Active" else " · Expired") + (if (mine) " · Yours" else ""),
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.bodySmall,
                )
                Text(
                    "${box.messageCount} messages · ${if (box.active) "Active until" else "Expired on"} ${mailboxWhen(box.expiresAt)}",
                    style = MaterialTheme.typography.bodySmall,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(onClick = { state.openMailbox(box.id) }) {
                        Text(
                            if (box.active && state.mailboxInRange) "Open / leave message" else "Open messages",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    if (mine) {
                        Button(onClick = { state.renewMailbox(box.id) }, enabled = !state.mailboxPosting) {
                            Text("Renew — $price", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
        return
    }
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Button(onClick = { state.closeMailbox() }) { Text("← All mailboxes", style = MaterialTheme.typography.bodySmall) }
        Text(
            opened.name + (if (opened.active) " · Active" else " · Expired") + (if (state.mailboxOwned) " · Yours" else ""),
            fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.bodySmall,
        )
    }
    Text(
        "${opened.messageCount} messages · ${if (opened.active) "Active until" else "Expired on"} ${mailboxWhen(opened.expiresAt)} · renew $price / ${cfg.periodDays} days",
        style = MaterialTheme.typography.bodySmall,
    )
    if (state.mailboxOwned) {
        Button(onClick = { state.renewMailbox(opened.id) }, enabled = !state.mailboxPosting) {
            Text("Renew — $price", style = MaterialTheme.typography.bodySmall)
        }
    }
    if (state.mailboxStatus.isNotEmpty()) Text(state.mailboxStatus, style = MaterialTheme.typography.bodySmall)
    if (state.mailboxMessages.isEmpty()) {
        Text("No messages in this mailbox yet.", style = MaterialTheme.typography.bodySmall)
    }
    for (message in state.mailboxMessages) {
        val decrypted = state.openedMailboxMessages[message.id]
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFFF7FAF9), RoundedCornerShape(8.dp))
                .padding(6.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text("Encrypted message · ${mailboxWhen(message.createdAt)}", style = MaterialTheme.typography.bodySmall)
            if (decrypted == null) {
                Text(
                    if (state.mailboxOwned) "Could not open this message." else "Encrypted for the owner. Only the owner can open it.",
                    style = MaterialTheme.typography.bodySmall,
                )
            } else {
                if (decrypted.text.isNotEmpty()) Text(decrypted.text, style = MaterialTheme.typography.bodySmall)
                val bytes = decrypted.mediaBytes
                if (bytes != null) {
                    if (decrypted.kind == "video") {
                        Text(
                            "Video (${decrypted.mediaMime}, ${bytes.size / 1024} KB) decrypted. Open it on the web app to play.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    } else {
                        val bitmap = remember(bytes) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }
                        if (bitmap != null) {
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "Decrypted mailbox image",
                                modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp),
                            )
                        } else {
                            Text("Image could not be shown.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
    val canSend = opened.active && state.mailboxInRange
    if (!opened.active) {
        Text("This mailbox has expired. Only a renewal by its owner accepts new messages.", style = MaterialTheme.typography.bodySmall)
    } else if (!state.mailboxInRange) {
        Text("You must be within ${data.contract.board.radiusMeters.toInt()} m of this tile’s center to leave a message.", style = MaterialTheme.typography.bodySmall)
    }
    if (canSend) {
        OutlinedTextField(
            value = state.mailboxText,
            onValueChange = { if (it.length <= cfg.maxTextLength) state.mailboxText = it },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Write a private message…") },
        )
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(onClick = onPickImage) { Text("Image", style = MaterialTheme.typography.bodySmall) }
            Button(onClick = onPickVideo) { Text("Video", style = MaterialTheme.typography.bodySmall) }
            state.mailboxMedia?.let { media ->
                Text("${media.size / 1024} KB ${media.mime}", style = MaterialTheme.typography.bodySmall)
            }
        }
        Button(onClick = { state.sendMailboxMessage() }, enabled = !state.mailboxPosting) {
            Text(if (state.mailboxPosting) "Encrypting…" else "Send encrypted message", style = MaterialTheme.typography.bodySmall)
        }
        Text(
            "Encrypted on your device for the mailbox owner. Only the owner can open it.",
            style = MaterialTheme.typography.bodySmall,
        )
    }
}
