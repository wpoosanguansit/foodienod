package com.foodienod.usamap.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.foodienod.usamap.core.BoardPost
import com.foodienod.usamap.core.FreenetTransport
import com.foodienod.usamap.core.PostKind
import com.foodienod.usamap.core.PostVisibility
import com.foodienod.usamap.core.RelayFreenetTransport
import com.foodienod.usamap.core.UsaData
import com.foodienod.usamap.core.UsaRules
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng as MapLibreLatLng
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.FeatureCollection

private const val PLACES_SOURCE_ID = "usa-places"
private const val USER_SOURCE_ID = "usa-user"
private const val BOARD_SOURCE_ID = "usa-board"
private const val SAMPLE_SOURCE_ID = "usa-sample-boards"
private const val SAMPLE_VIEW_SOURCE_ID = "usa-sample-view"
private const val PLACES_COLOR = "#c2410c"
private const val USER_COLOR = "#2563eb"
private const val BOARD_COLOR = "#16a34a"
private const val SAMPLE_COLOR = "#0d9488"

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

private fun sampleBoardsGeoJson(data: UsaData): String {
    val features = JSONArray()
    for (board in data.sampleBoards) {
        features.put(
            JSONObject()
                .put("type", "Feature")
                .put("properties", JSONObject().put("id", board.id).put("name", board.name).put("kind", "sample-board"))
                .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(board.center.lng).put(board.center.lat))),
        )
    }
    return JSONObject().put("type", "FeatureCollection").put("features", features).toString()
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
    // Sample boards draw as a teal halo under each orange restaurant pin.
    style.addSource(GeoJsonSource(SAMPLE_SOURCE_ID, FeatureCollection.fromJson(sampleBoardsGeoJson(data))))
    val sampleLayer = CircleLayer("usa-sample-boards-layer", SAMPLE_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(16f),
            PropertyFactory.circleColor(SAMPLE_COLOR),
            PropertyFactory.circleStrokeWidth(2f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(sampleLayer)
    style.addSource(GeoJsonSource(PLACES_SOURCE_ID, FeatureCollection.fromJson(placesGeoJson(data))))
    val placesLayer = CircleLayer("usa-places-layer", PLACES_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(7f),
            PropertyFactory.circleColor(PLACES_COLOR),
            PropertyFactory.circleStrokeWidth(2f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(placesLayer)

    style.addSource(GeoJsonSource(USER_SOURCE_ID, empty))
    val userLayer = CircleLayer("usa-user-layer", USER_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(9f),
            PropertyFactory.circleColor(USER_COLOR),
            PropertyFactory.circleStrokeWidth(3f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(userLayer)

    style.addSource(GeoJsonSource(BOARD_SOURCE_ID, empty))
    val boardLayer = CircleLayer("usa-board-layer", BOARD_SOURCE_ID)
        .withProperties(
            PropertyFactory.circleRadius(13f),
            PropertyFactory.circleColor(BOARD_COLOR),
            PropertyFactory.circleStrokeWidth(2f),
            PropertyFactory.circleStrokeColor("#ffffff"),
        )
    style.addLayer(boardLayer)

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
    val state = remember(data, transport) { UsaMapState(data, transport, scope) }
    val mapView = remember(context) {
        UsaMapLibreInitializer.ensure(context)
        MapView(context)
    }
    var map by remember { mutableStateOf<org.maplibre.android.maps.MapLibreMap?>(null) }
    var style by remember { mutableStateOf<Style?>(null) }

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

    // Draw the user marker and the current board cell marker.
    LaunchedEffect(style, state.userLocation, state.boardCenter, state.viewedBoard?.id) {
        val loaded = style ?: return@LaunchedEffect
        val user = state.userLocation
        loaded.getSourceAs<GeoJsonSource>(USER_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(pointGeoJson(user?.lng, user?.lat, "user")))
        val center = state.boardCenter
        loaded.getSourceAs<GeoJsonSource>(BOARD_SOURCE_ID)
            ?.setGeoJson(FeatureCollection.fromJson(pointGeoJson(center?.lng, center?.lat, "board")))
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
    LaunchedEffect(state.viewedBoard?.id) {
        if (state.viewedBoard != null) panelOpen = true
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
                state.notice.ifEmpty { "Tap a teal sample board on the map, or a sample chip in the board panel." },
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
                    Text("Sample boards", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        for (item in data.sampleBoards) {
                            Button(onClick = { state.selectSampleBoard(item.id) }) {
                                Text(item.name + if (sample?.id == item.id) " ✓" else "", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    if (sample != null) {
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
                    } else {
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

            for (post in state.posts) {
                PostCard(post = post, state = state)
            }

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
            if (state.status.isNotEmpty()) {
                Text(state.status, style = MaterialTheme.typography.bodySmall)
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
