package com.foodienod.usamap.core

import android.content.Context
import arrow.core.Either
import arrow.core.raise.either
import org.json.JSONArray
import org.json.JSONObject

/** Loads the bundled contract, states/cities, and places into the core models. */
object UsaDataLoader {
    fun loadFromAssets(context: Context, dir: String = "usa"): Either<UsaError, UsaData> {
        return either {
            val assets = context.assets
            val contractText = assets.open("$dir/contract.json").bufferedReader().use { it.readText() }
            val regionsText = assets.open("$dir/regions.json").bufferedReader().use { it.readText() }
            val placesText = assets.open("$dir/places.json").bufferedReader().use { it.readText() }
            val boardsText = try {
                assets.open("$dir/boards.json").bufferedReader().use { it.readText() }
            } catch (_: Exception) {
                "{\"boards\":[]}"
            }
            when (val parsed = parse(contractText, regionsText, placesText, boardsText)) {
                is Either.Left -> raise(parsed.value)
                is Either.Right -> parsed.value
            }
        }
    }

    fun parse(
        contractText: String,
        regionsText: String,
        placesText: String,
        boardsText: String = "{\"boards\":[]}",
    ): Either<UsaError, UsaData> {
        return try {
            val contractJson = JSONObject(contractText)
            val regionsJson = JSONObject(regionsText)
            val placesJson = JSONObject(placesText)
            val boardsJson = JSONObject(boardsText)
            Either.Right(parseData(contractJson, regionsJson, placesJson, boardsJson))
        } catch (error: Exception) {
            Either.Left(UsaError("USA data is not valid JSON: ${error.message}"))
        }
    }

    private fun strings(array: JSONArray?): List<String> {
        if (array == null) return emptyList()
        val out = ArrayList<String>()
        for (i in 0 until array.length()) out.add(array.optString(i))
        return out
    }

    private fun parseData(
        contractJson: JSONObject,
        regionsJson: JSONObject,
        placesJson: JSONObject,
        boardsJson: JSONObject = JSONObject(),
    ): UsaData {
        val provider = contractJson.getJSONObject("provider")
        val view = contractJson.getJSONObject("view")
        val center = view.getJSONArray("fallbackCenter")
        val drill = contractJson.getJSONObject("drill")
        val levelZoom = drill.getJSONObject("levelMinZoom")
        val board = contractJson.getJSONObject("board")
        val visibility = contractJson.getJSONObject("visibility")
        val zk = contractJson.getJSONObject("zk")
        val freenet = contractJson.getJSONObject("freenet")
        val mailboxCfg = contractJson.optJSONObject("mailbox") ?: JSONObject()
        val placesCfg = contractJson.getJSONObject("places")

        val levelMinZoom = HashMap<DrillLevel, Double>()
        for (level in DrillLevel.entries) {
            levelMinZoom[level] = levelZoom.getDouble(level.wire)
        }
        val modes = strings(visibility.optJSONArray("modes")).mapNotNull { PostVisibility.fromWire(it) }
        val contract = UsaContract(
            version = contractJson.optInt("version", 1),
            name = contractJson.optString("name", ""),
            provider = ProviderConfig(
                styleUrl = provider.getString("styleUrl"),
                attribution = provider.optString("attribution", ""),
                geocoder = provider.optString("geocoder", ""),
            ),
            view = ViewConfig(
                fallbackCenterLng = center.getDouble(0),
                fallbackCenterLat = center.getDouble(1),
                fallbackZoom = view.getDouble("fallbackZoom"),
                locationZoom = view.getDouble("locationZoom"),
                minZoom = view.getDouble("minZoom"),
                maxZoom = view.getDouble("maxZoom"),
                stateFitMaxZoom = view.getDouble("stateFitMaxZoom"),
                cityZoom = view.getDouble("cityZoom"),
                addressZoom = view.getDouble("addressZoom"),
            ),
            drill = DrillConfig(levelMinZoom),
            board = BoardConfig(
                radiusMeters = board.getDouble("radiusMeters"),
                cellDegrees = board.getDouble("cellDegrees"),
                maxTextLength = board.getInt("maxTextLength"),
                maxSnapshotBytes = board.getLong("maxSnapshotBytes"),
                maxVideoBytes = board.getLong("maxVideoBytes"),
                allowedImageTypes = strings(board.optJSONArray("allowedImageTypes")),
                allowedVideoTypes = strings(board.optJSONArray("allowedVideoTypes")),
                maxPostsPerBoard = board.getInt("maxPostsPerBoard"),
                publicBoardListLimit = board.optInt("publicBoardListLimit", 50),
            ),
            visibility = VisibilityConfig(
                modes = modes,
                default = PostVisibility.fromWire(visibility.optString("default", "public")) ?: PostVisibility.PUBLIC,
            ),
            zk = ZkConfig(
                kdf = zk.getString("kdf"),
                iterations = zk.getInt("iterations"),
                cipher = zk.getString("cipher"),
                saltBytes = zk.getInt("saltBytes"),
                ivBytes = zk.getInt("ivBytes"),
                keyBits = zk.getInt("keyBits"),
                envelopeVersion = zk.getInt("envelopeVersion"),
            ),
            freenet = FreenetConfig(
                contractKey = freenet.optString("contractKey", ""),
                gatewayUrl = freenet.optString("gatewayUrl", ""),
                commandPath = freenet.optString("commandPath", ""),
                relayPath = freenet.optString("relayPath", "/api/usa/freenet"),
                stateVersion = freenet.optInt("stateVersion", 1),
            ),
            mailbox = MailboxConfig(
                priceMicros = mailboxCfg.optLong("priceMicros", 1000L),
                currency = mailboxCfg.optString("currency", "USD"),
                periodDays = mailboxCfg.optInt("periodDays", 30),
                trialMicros = mailboxCfg.optLong("trialMicros", 50000L),
                maxMailboxesPerBoard = mailboxCfg.optInt("maxMailboxesPerBoard", 12),
                maxMessagesPerMailbox = mailboxCfg.optInt("maxMessagesPerMailbox", 100),
                maxNameLength = mailboxCfg.optInt("maxNameLength", 40),
                maxTextLength = mailboxCfg.optInt("maxTextLength", 280),
                maxEnvelopeChars = mailboxCfg.optInt("maxEnvelopeChars", 24000),
                keyAlg = mailboxCfg.optString("keyAlg", "ECDH-P256"),
                kdf = mailboxCfg.optString("kdf", "HKDF-SHA256"),
                cipher = mailboxCfg.optString("cipher", "AES-256-GCM"),
                hkdfInfo = mailboxCfg.optString("hkdfInfo", "foodienod-mailbox-v1"),
                envelopeVersion = mailboxCfg.optInt("envelopeVersion", 1),
            ),
            places = PlacesConfig(
                categories = strings(placesCfg.optJSONArray("categories")),
                visibleMinZoom = placesCfg.getDouble("visibleMinZoom"),
                addressSearchMinZoom = placesCfg.getDouble("addressSearchMinZoom"),
            ),
        )

        val states = ArrayList<StateRegion>()
        val statesArray = regionsJson.getJSONArray("states")
        for (i in 0 until statesArray.length()) {
            val item = statesArray.getJSONObject(i)
            val bounds = item.getJSONObject("bounds")
            states.add(
                StateRegion(
                    code = item.getString("code"),
                    name = item.getString("name"),
                    lng = item.getDouble("lng"),
                    lat = item.getDouble("lat"),
                    bounds = StateBounds(
                        west = bounds.getDouble("west"),
                        east = bounds.getDouble("east"),
                        south = bounds.getDouble("south"),
                        north = bounds.getDouble("north"),
                    ),
                ),
            )
        }
        val cities = ArrayList<City>()
        val citiesArray = regionsJson.optJSONArray("cities")
        if (citiesArray != null) {
            for (i in 0 until citiesArray.length()) {
                val item = citiesArray.getJSONObject(i)
                cities.add(
                    City(
                        name = item.getString("name"),
                        state = item.getString("state"),
                        lng = item.getDouble("lng"),
                        lat = item.getDouble("lat"),
                    ),
                )
            }
        }
        val places = ArrayList<Place>()
        val placesArray = placesJson.getJSONArray("places")
        for (i in 0 until placesArray.length()) {
            val item = placesArray.getJSONObject(i)
            places.add(
                Place(
                    id = item.getString("id"),
                    name = item.getString("name"),
                    category = item.optString("category", ""),
                    address = item.optString("address", ""),
                    city = item.optString("city", ""),
                    state = item.optString("state", ""),
                    lng = item.getDouble("lng"),
                    lat = item.getDouble("lat"),
                ),
            )
        }
        val sampleBoards = ArrayList<SampleBoard>()
        val boardsArray = boardsJson.optJSONArray("boards")
        if (boardsArray != null) {
            for (i in 0 until boardsArray.length()) {
                val item = boardsArray.getJSONObject(i)
                val center = item.getJSONObject("center")
                val samplePosts = ArrayList<SampleBoardPost>()
                val postsArray = item.optJSONArray("posts")
                if (postsArray != null) {
                    for (j in 0 until postsArray.length()) {
                        val post = postsArray.getJSONObject(j)
                        samplePosts.add(
                            SampleBoardPost(
                                id = post.getString("id"),
                                createdAt = post.getLong("createdAt"),
                                author = post.optString("author", "Sample neighbor"),
                                text = post.optString("text", ""),
                            ),
                        )
                    }
                }
                sampleBoards.add(
                    SampleBoard(
                        id = item.getString("id"),
                        name = item.getString("name"),
                        placeId = item.optString("placeId", ""),
                        boardId = item.getString("boardId"),
                        center = LatLng(center.getDouble("lng"), center.getDouble("lat")),
                        city = item.optString("city", ""),
                        state = item.optString("state", ""),
                        address = item.optString("address", ""),
                        posts = samplePosts,
                    ),
                )
            }
        }
        return UsaData(contract, states, cities, places, sampleBoards)
    }
}
