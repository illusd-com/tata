package cc.huhm.tata.ui

import android.content.Context
import android.os.Handler
import android.os.Looper
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.offline.OfflineManager
import org.maplibre.android.offline.OfflineRegion
import org.maplibre.android.offline.OfflineRegionError
import org.maplibre.android.offline.OfflineRegionStatus
import org.maplibre.android.offline.OfflineTilePyramidRegionDefinition

fun downloadMapArea(context: Context, lat: Double, lng: Double, onUpdate: (String) -> Unit) {
    val manager = OfflineManager.getInstance(context)
    manager.setOfflineMapboxTileCountLimit(6000)
    val bounds = LatLngBounds.Builder()
        .include(LatLng(lat + 0.045, lng - 0.045))
        .include(LatLng(lat - 0.045, lng + 0.045))
        .build()
    val definition = OfflineTilePyramidRegionDefinition(
        MAP_STYLE,
        bounds,
        12.0,
        14.0,
        context.resources.displayMetrics.density,
    )
    val main = Handler(Looper.getMainLooper())
    manager.createOfflineRegion(
        definition,
        "踏踏附近地圖".toByteArray(),
        object : OfflineManager.CreateOfflineRegionCallback {
            override fun onCreate(region: OfflineRegion) {
                region.setObserver(object : OfflineRegion.OfflineRegionObserver {
                    override fun onStatusChanged(status: OfflineRegionStatus) {
                        val pct = if (status.requiredResourceCount == 0L) 0 else (100 * status.completedResourceCount / status.requiredResourceCount)
                        val message = if (status.isComplete) "這附近的地圖已留在手機上。" else "正在下載地圖 $pct%"
                        main.post { onUpdate(message) }
                    }

                    override fun onError(error: OfflineRegionError) {
                        main.post { onUpdate("地圖下載中斷。") }
                    }

                    override fun mapboxTileCountLimitExceeded(limit: Long) {
                        main.post { onUpdate("圖磚數量已到上限，先留下目前這一段。") }
                    }
                })
                region.setDownloadState(OfflineRegion.STATE_ACTIVE)
            }

            override fun onError(error: String) {
                main.post { onUpdate(error.ifBlank { "目前沒辦法下載這附近的地圖。" }) }
            }
        },
    )
}
