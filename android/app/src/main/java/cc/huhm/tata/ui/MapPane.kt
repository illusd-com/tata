package cc.huhm.tata.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import org.json.JSONArray
import org.json.JSONObject
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource

const val MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty"

@Composable
fun TrackMap(
    segments: List<List<Pair<Double, Double>>> = emptyList(),
    pin: Pair<Double, Double>? = null,
    onPick: ((Double, Double) -> Unit)? = null,
    modifier: Modifier = Modifier.height(280.dp).fillMaxWidth(),
) {
    val pick = rememberUpdatedState(onPick)
    val latestSegments = rememberUpdatedState(segments)
    val latestPin = rememberUpdatedState(pin)
    Column {
        AndroidView(
            modifier = modifier.glassCard(),
            factory = { context ->
                MapView(context).apply {
                    onCreate(null)
                    getMapAsync { map ->
                        map.setStyle(Style.Builder().fromUri(MAP_STYLE)) { style ->
                            style.addSource(GeoJsonSource("track"))
                            style.addLayer(
                                LineLayer("track-line", "track").withProperties(
                                    PropertyFactory.lineColor("#E6D5BB"),
                                    PropertyFactory.lineWidth(4f),
                                    PropertyFactory.lineCap("round"),
                                    PropertyFactory.lineJoin("round"),
                                ),
                            )
                            style.addSource(GeoJsonSource("pin"))
                            style.addLayer(
                                CircleLayer("pin-layer", "pin").withProperties(
                                    PropertyFactory.circleRadius(7f),
                                    PropertyFactory.circleColor("#A5BDC9"),
                                    PropertyFactory.circleStrokeWidth(2f),
                                    PropertyFactory.circleStrokeColor("#FAF6EB"),
                                ),
                            )
                            this@apply.setTag(map)
                            draw(map, latestSegments.value, latestPin.value)
                        }
                        map.uiSettings.isAttributionEnabled = true
                        map.addOnMapClickListener { latLng ->
                            pick.value?.invoke(latLng.latitude, latLng.longitude)
                            true
                        }
                    }
                }
            },
            update = { view ->
                view.onStart()
                view.onResume()
                val map = view.tag as? org.maplibre.android.maps.MapLibreMap ?: return@AndroidView
                draw(map, segments, pin)
            },
            onRelease = { view ->
                view.onPause()
                view.onStop()
                view.onDestroy()
            },
        )
        Text("地圖 © OpenStreetMap 貢獻者 · OpenFreeMap", color = Paper.copy(alpha = 0.7f), fontSize = 11.sp)
    }
}

private fun draw(map: org.maplibre.android.maps.MapLibreMap, segments: List<List<Pair<Double, Double>>>, pin: Pair<Double, Double>?) {
    val style = map.style ?: return
    (style.getSourceAs<GeoJsonSource>("track"))?.setGeoJson(lineJson(segments))
    (style.getSourceAs<GeoJsonSource>("pin"))?.setGeoJson(pinJson(pin))
    val coords = segments.flatten().toMutableList()
    if (pin != null) coords += pin
    if (coords.size == 1) {
        map.cameraPosition = CameraPosition.Builder().target(LatLng(coords[0].first, coords[0].second)).zoom(13.0).build()
    } else if (coords.size > 1) {
        val bounds = LatLngBounds.Builder()
        coords.forEach { bounds.include(LatLng(it.first, it.second)) }
        map.easeCamera(CameraUpdateFactory.newLatLngBounds(bounds.build(), 80))
    }
}

private fun lineJson(segments: List<List<Pair<Double, Double>>>): String {
    val lines = JSONArray()
    segments.filter { it.size > 1 }.forEach { segment ->
        val line = JSONArray()
        segment.forEach { (lat, lng) -> line.put(JSONArray().put(lng).put(lat)) }
        lines.put(line)
    }
    return JSONObject()
        .put("type", "Feature")
        .put("properties", JSONObject())
        .put("geometry", JSONObject().put("type", "MultiLineString").put("coordinates", lines))
        .toString()
}

private fun pinJson(pin: Pair<Double, Double>?): String {
    if (pin == null) return """{"type":"FeatureCollection","features":[]}"""
    return JSONObject()
        .put("type", "Feature")
        .put("properties", JSONObject())
        .put("geometry", JSONObject().put("type", "Point").put("coordinates", JSONArray().put(pin.second).put(pin.first)))
        .toString()
}
