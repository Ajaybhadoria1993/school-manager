package com.educentrex.school

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/** Saves a PDF from a link into the phone's Downloads, with Android's own downloader and its "downloaded" notification. */
class DownloadsModule(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
  override fun getName(): String = "Downloads"

  @ReactMethod
  fun save(url: String, fileName: String, promise: Promise) {
    // Before Android 10 the shared Downloads folder needs a storage permission: the browser saves it there instead.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise.reject("UNSUPPORTED", "This phone saves files through the browser")
      return
    }
    try {
      val name = fileName.replace(Regex("[^A-Za-z0-9._-]+"), "-")
      val request =
          DownloadManager.Request(Uri.parse(url))
              .setTitle(name)
              .setMimeType("application/pdf")
              .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
              .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
      (app.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
      promise.resolve(name)
    } catch (e: Exception) {
      promise.reject("DOWNLOAD_FAILED", e.message, e)
    }
  }
}

class DownloadsPackage : ReactPackage {
  @Deprecated("Needed by the interop layer for classic native modules")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(DownloadsModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
