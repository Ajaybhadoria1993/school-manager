package com.educentrex.school

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import androidx.appcompat.app.AppCompatDelegate
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(AppSplashPackage())
          add(DownloadsPackage())
          add(TripPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // The app is always light (styles.xml). On a phone in dark mode React Native would otherwise draw Android's
    // Back / Home / Recents buttons white, which cannot be seen on the light pages.
    AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO)
    makeNotificationChannel()
    loadReactNative(this)
  }

  /**
   * The channel the server's push messages ring on (`ANDROID_CHANNEL` in the backend's push.service.ts). From Android 8 a notification
   * needs a channel, and only one of high importance shows a banner and makes a sound.
   */
  private fun makeNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel =
      NotificationChannel("educentrex_default", "School updates", NotificationManager.IMPORTANCE_HIGH)
    channel.description = "Leave requests, attendance, exams, trips and other news of the school"
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }
}
