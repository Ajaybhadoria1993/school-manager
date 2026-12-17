package com.educentrex.school

import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Enough to stop looking; else the most accurate fix of these seconds. */
private const val GOOD_METRES = 20f
private const val WAIT_MS = 10_000L

/**
 * Where the phone is now, once: for marking attendance at school (src/core/device/location.ts). The permission is asked in JavaScript first.
 * A position made up by a "fake location" app is refused.
 */
class LocationModule(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
  override fun getName(): String = "DeviceLocation"

  @ReactMethod
  fun current(promise: Promise) {
    val locations = app.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val wanted = mutableListOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    if (Build.VERSION.SDK_INT >= 31) wanted.add(LocationManager.FUSED_PROVIDER)
    val providers = wanted.filter { it in locations.allProviders && locations.isProviderEnabled(it) }
    if (providers.isEmpty()) {
      promise.reject("LOCATION_OFF", "Turn on Location on this phone, then try again.")
      return
    }

    // Everything below runs on the main thread, so `done` needs no lock.
    val main = Handler(Looper.getMainLooper())
    main.post {
      var best: Location? = null
      var done = false
      lateinit var listener: LocationListener
      val finish = Runnable {
        if (done) return@Runnable
        done = true
        locations.removeUpdates(listener)
        val spot = best
        when {
          spot == null -> promise.reject("NO_FIX", "Could not find your location. Go near a window or outside and try again.")
          isMadeUp(spot) -> promise.reject("FAKE_LOCATION", "Turn off the fake location app on this phone, then try again.")
          else -> promise.resolve(
              Arguments.createMap().apply {
                putDouble("latitude", spot.latitude)
                putDouble("longitude", spot.longitude)
                putDouble("accuracy", spot.accuracy.toDouble())
              }
          )
        }
      }
      listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          val held = best
          if (held == null || location.accuracy < held.accuracy) best = location
          if (location.accuracy <= GOOD_METRES) finish.run()
        }

        // Android before 11 calls these and has no default for them.
        override fun onProviderEnabled(provider: String) {}

        override fun onProviderDisabled(provider: String) {}

        @Deprecated("Not called since Android 10")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
      }
      try {
        providers.forEach { locations.requestLocationUpdates(it, 0L, 0f, listener, Looper.getMainLooper()) }
        main.postDelayed(finish, WAIT_MS)
      } catch (e: SecurityException) {
        done = true
        locations.removeUpdates(listener)
        promise.reject("LOCATION_DENIED", "Allow location (precise) for this app, then try again.")
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun isMadeUp(spot: Location): Boolean = if (Build.VERSION.SDK_INT >= 31) spot.isMock else spot.isFromMockProvider
}
