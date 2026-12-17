package com.educentrex.school

import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/** The "My trip" card's way to TripService: start it, stop it, and ask how it is doing (src/features/trip/tracker.ts). */
class TripModule(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
  override fun getName(): String = "TripTracker"

  @ReactMethod
  fun start(url: String, key: String, vehicle: String, promise: Promise) {
    try {
      TripService.start(app, url, key, vehicle)
      promise.resolve(null)
    } catch (e: Exception) {
      TripService.stop(app)
      promise.reject("TRIP_NOT_STARTED", "Could not start sharing the location", e)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    TripService.stop(app)
    promise.resolve(null)
  }

  @ReactMethod
  fun status(promise: Promise) {
    val saved = TripService.prefs(app)
    val map = Arguments.createMap()
    map.putBoolean("running", saved.getBoolean("running", false))
    map.putInt("sent", saved.getInt("sent", 0))
    map.putDouble("lastSentAt", saved.getLong("lastSentAt", 0L).toDouble())
    if (saved.contains("speed")) map.putDouble("speedKmph", saved.getFloat("speed", 0f).toDouble()) else map.putNull("speedKmph")
    map.putString("problem", saved.getString("problem", null))
    promise.resolve(map)
  }

  /** Whether the phone's GPS is switched on. */
  @ReactMethod
  fun locationOn(promise: Promise) {
    val locations = app.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    promise.resolve(locations.isProviderEnabled(LocationManager.GPS_PROVIDER))
  }

  /** The phone's battery-saving list: some phones stop a running trip unless the app is left out of it. */
  @ReactMethod
  fun openBatterySettings(promise: Promise) {
    try {
      app.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("NO_SETTINGS", "Open the phone's battery settings and allow this app", e)
    }
  }
}

class TripPackage : ReactPackage {
  @Deprecated("Needed by the interop layer for classic native modules")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(TripModule(reactContext), LocationModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
