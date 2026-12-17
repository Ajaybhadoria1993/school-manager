package com.educentrex.school

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * The driver's trip while it runs: a foreground service that reads the GPS and sends the newest position to the school every few seconds,
 * with the screen off or another app open. It does this itself, not through JavaScript, which Android may pause in the background.
 * What it was told and how it is doing are kept in preferences, for the app's "My trip" card and for a restart by Android.
 */
class TripService : Service(), LocationListener {

  companion object {
    private const val PREFS = "trip"
    private const val CHANNEL = "trip"
    private const val NOTIFICATION_ID = 71
    private const val SEND_EVERY_SECONDS = 5L
    /** A reading older than this is not sent: the school then sees the bus go quiet instead of a stale dot. */
    private const val FRESH_FOR_MS = 30_000L
    /** The server ends a trip after this long too (TRIP_MAX_HOURS). */
    private const val MAX_TRIP_MS = 12L * 60 * 60 * 1000

    fun prefs(context: Context): SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun start(context: Context, url: String, key: String, vehicle: String) {
      prefs(context).edit().clear()
          .putString("url", url)
          .putString("key", key)
          .putString("vehicle", vehicle)
          .putBoolean("running", true)
          .apply()
      ContextCompat.startForegroundService(context, Intent(context, TripService::class.java))
    }

    fun stop(context: Context) {
      prefs(context).edit().putBoolean("running", false).remove("key").remove("problem").apply()
      context.stopService(Intent(context, TripService::class.java))
    }
  }

  @Volatile private var latest: Location? = null
  @Volatile private var latestAt = 0L
  private var sender: ScheduledExecutorService? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val saved = prefs(this)
    try {
      // Must be first: Android gives a foreground service a few seconds to show its notification.
      ServiceCompat.startForeground(
          this,
          NOTIFICATION_ID,
          notification(saved.getString("vehicle", null)),
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0,
      )
    } catch (e: Exception) {
      end("Android did not let the trip run in the background. Open the app and start again.")
      return START_NOT_STICKY
    }
    val url = saved.getString("url", null)
    val key = saved.getString("key", null)
    if (!saved.getBoolean("running", false) || url == null || key == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (sender == null && !listen()) {
      return START_NOT_STICKY
    }
    sender?.shutdownNow()
    val startedAt = SystemClock.elapsedRealtime()
    sender = Executors.newSingleThreadScheduledExecutor().also {
      it.scheduleWithFixedDelay({ tick(url, key, startedAt) }, 1, SEND_EVERY_SECONDS, TimeUnit.SECONDS)
    }
    return START_STICKY
  }

  /** Starts the GPS and keeps the processor awake; false (and the trip ended) when the phone does not allow it. */
  private fun listen(): Boolean {
    try {
      val locations = getSystemService(Context.LOCATION_SERVICE) as LocationManager
      locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 0f, this, Looper.getMainLooper())
    } catch (e: SecurityException) {
      end("Location is not allowed for this app. Allow it in the phone's settings, then start again.")
      return false
    } catch (e: IllegalArgumentException) {
      end("This phone has no GPS.")
      return false
    }
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "educentrex:trip").apply { acquire(MAX_TRIP_MS) }
    return true
  }

  private fun tick(url: String, key: String, startedAt: Long) {
    try {
      if (SystemClock.elapsedRealtime() - startedAt > MAX_TRIP_MS) {
        end("The trip was ended after 12 hours.")
        return
      }
      val fix = latest
      if (fix == null || SystemClock.elapsedRealtime() - latestAt > FRESH_FOR_MS) {
        note("Waiting for the GPS signal. Keep Location on.")
        return
      }
      send(url, key, fix)
    } catch (e: Exception) {
      // No internet for a while: the next turn tries again.
      note("No internet, or the school's server is not answering. Still trying.")
    }
  }

  private fun send(url: String, key: String, fix: Location) {
    val speed = if (fix.hasSpeed()) Math.round(fix.speed * 36.0) / 10.0 else null
    val body = JSONObject()
        .put("lat", fix.latitude)
        .put("lng", fix.longitude)
        .put("speedKmph", speed ?: JSONObject.NULL)
        .put("heading", if (fix.hasBearing() && speed != null && speed >= 3) Math.floorMod(Math.round(fix.bearing), 360) else JSONObject.NULL)
        .put("accuracy", if (fix.hasAccuracy()) Math.round(fix.accuracy) else JSONObject.NULL)
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.requestMethod = "POST"
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      connection.setRequestProperty("X-Tracking-Link", key)
      connection.outputStream.use { it.write(body.toString().toByteArray()) }
      val status = connection.responseCode
      val saved = prefs(this)
      // An answer that arrives after End trip says nothing any more.
      if (!saved.getBoolean("running", false) || saved.getString("key", null) != key) {
        return
      }
      when {
        status == 401 -> end("This trip was ended by the school, or started on another phone.")
        // The super admin switched tracking off: no position will be taken, so stop reading the location.
        status == 403 && switchedOff(connection) -> end("Live tracking is turned off for your school.")
        status in 200..299 -> {
          val edit = saved.edit()
              .putInt("sent", saved.getInt("sent", 0) + 1)
              .putLong("lastSentAt", System.currentTimeMillis())
              .remove("problem")
          if (speed != null) edit.putFloat("speed", speed.toFloat()) else edit.remove("speed")
          edit.apply()
        }
        else -> note("The school's server did not take the position. Still trying.")
      }
    } finally {
      connection.disconnect()
    }
  }

  private fun switchedOff(connection: HttpURLConnection) =
      connection.errorStream?.bufferedReader()?.use { it.readText() }?.contains("FEATURE_DISABLED") == true

  private fun note(problem: String) {
    val saved = prefs(this)
    if (saved.getBoolean("running", false)) saved.edit().putString("problem", problem).apply()
  }

  /** The trip cannot go on: says why (the card shows it) and stops. */
  private fun end(why: String) {
    prefs(this).edit().putBoolean("running", false).remove("key").putString("problem", why).apply()
    stopSelf()
  }

  private fun notification(vehicle: String?): Notification {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Bus trip", NotificationManager.IMPORTANCE_LOW))
    }
    val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(android.R.drawable.ic_menu_mylocation)
        .setContentTitle(if (vehicle == null) "Trip running" else "Trip running: $vehicle")
        .setContentText("Your location is shared with the school. Tap to end the trip.")
        .setContentIntent(open)
        .setOngoing(true)
        .build()
  }

  override fun onLocationChanged(location: Location) {
    latest = location
    latestAt = SystemClock.elapsedRealtime()
  }

  // Before Android 11 these have no default body: a phone calls them and the app would stop without them.
  override fun onProviderEnabled(provider: String) {}

  override fun onProviderDisabled(provider: String) {
    note("Location is switched off on this phone. Turn it on.")
  }

  @Deprecated("Called by Android before version 10")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

  override fun onDestroy() {
    sender?.shutdownNow()
    sender = null
    (getSystemService(Context.LOCATION_SERVICE) as LocationManager).removeUpdates(this)
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }
}
