package com.foodienod.map.core

import android.content.Context
import arrow.core.Either
import arrow.core.left
import arrow.core.right
import org.json.JSONArray
import org.json.JSONObject

/** Parses the shared contract and roads JSON into the functional core model. */
object MapDataLoader {
    fun loadFromAssets(context: Context): Either<MapError, MapData> =
        try {
            val contractJson = context.assets.open("map/contract.json").bufferedReader().use { it.readText() }
            val roadsJson = context.assets.open("map/roads.json").bufferedReader().use { it.readText() }
            val driversJson = try {
                context.assets.open("map/drivers.json").bufferedReader().use { it.readText() }
            } catch (_: Exception) {
                "{\"drivers\":[]}"
            }
            parse(contractJson, roadsJson, driversJson)
        } catch (error: Exception) {
            MapError("Could not read map assets: ${error.message}").left()
        }

    fun parse(
        contractJson: String,
        roadsJson: String,
        driversJson: String = "{\"drivers\":[]}",
    ): Either<MapError, MapData> =
        try {
            val contract = parseContract(JSONObject(contractJson))
            val roads = parseRoads(JSONArray(JSONObject(roadsJson).getJSONArray("roads").toString()))
            val drivers = parseDrivers(JSONObject(driversJson))
            RoadNetwork.build(roads).map { network -> MapData(contract, network, drivers) }
        } catch (error: Exception) {
            MapError("Invalid map data: ${error.message}").left()
        }

    private fun parseDrivers(json: JSONObject): List<DriverProfile> {
        val array = json.optJSONArray("drivers") ?: return emptyList()
        val drivers = ArrayList<DriverProfile>(array.length())
        for (index in 0 until array.length()) {
            val item = array.getJSONObject(index)
            val destinationJson = item.optJSONObject("destination")
            val destination = if (destinationJson == null) null else Destination(
                name = destinationJson.getString("name"),
                address = destinationJson.getString("address"),
                longitude = destinationJson.getDouble("lng"),
                latitude = destinationJson.getDouble("lat"),
            )
            drivers.add(
                DriverProfile(
                    carId = item.getString("carId"),
                    name = item.getString("name"),
                    vehicle = item.getString("vehicle"),
                    rating = item.getDouble("rating"),
                    trips = item.getInt("trips"),
                    destination = destination,
                ),
            )
        }
        return drivers
    }

    private fun parseContract(json: JSONObject): MapContract {
        val provider = json.getJSONObject("provider")
        val view = json.getJSONObject("view")
        val center = view.getJSONArray("center")
        val simulation = json.getJSONObject("simulation")
        val scalesJson = simulation.getJSONArray("speedScales")
        val colors = json.getJSONObject("colors")
        val rendering = json.getJSONObject("rendering")
        return MapContract(
            styleUrl = provider.getString("styleUrl"),
            attribution = provider.getString("attribution"),
            center = Coordinate(center.getDouble(0), center.getDouble(1)),
            zoom = view.getDouble("zoom"),
            minZoom = view.getDouble("minZoom"),
            maxZoom = view.getDouble("maxZoom"),
            simulation = SimulationContract(
                carCount = simulation.getInt("carCount"),
                tickHz = simulation.getInt("tickHz"),
                seed = simulation.getInt("seed"),
                speedMinMps = simulation.getDouble("speedMinMps"),
                speedMaxMps = simulation.getDouble("speedMaxMps"),
                speedScales = List(scalesJson.length()) { scalesJson.getDouble(it) },
                defaultSpeedScale = simulation.getDouble("defaultSpeedScale"),
                laneOffsetDegrees = simulation.getDouble("laneOffsetDegrees"),
                minGapMeters = simulation.getDouble("minGapMeters"),
                selectedCarId = simulation.getString("selectedCarId"),
            ),
            colors = ColorContract(
                fast = colors.getString("fast"),
                medium = colors.getString("medium"),
                slow = colors.getString("slow"),
                selected = colors.getString("selected"),
                stroke = colors.getString("stroke"),
            ),
            rendering = RenderingContract(
                circleRadiusPx = rendering.getDouble("circleRadiusPx").toFloat(),
                selectedRadiusPx = rendering.getDouble("selectedRadiusPx").toFloat(),
                strokeWidthPx = rendering.getDouble("strokeWidthPx").toFloat(),
                maxUpdateHz = rendering.getInt("maxUpdateHz"),
                fastThresholdMps = rendering.getDouble("fastThresholdMps"),
                slowThresholdMps = rendering.getDouble("slowThresholdMps"),
            ),
        )
    }

    private fun parseRoads(array: JSONArray): List<Road> {
        val roads = ArrayList<Road>(array.length())
        for (index in 0 until array.length()) {
            val roadJson = array.getJSONObject(index)
            val pointsJson = roadJson.getJSONArray("points")
            val points = ArrayList<Coordinate>(pointsJson.length())
            for (pointIndex in 0 until pointsJson.length()) {
                val point = pointsJson.getJSONArray(pointIndex)
                points.add(Coordinate(point.getDouble(0), point.getDouble(1)))
            }
            Road.build(roadJson.getString("id"), roadJson.getString("name"), points)?.let(roads::add)
        }
        return roads
    }
}
