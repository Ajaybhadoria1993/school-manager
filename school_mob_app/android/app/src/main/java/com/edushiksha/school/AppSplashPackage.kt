package com.edushiksha.school

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/** Lets JS say "I am ready", so the native launch window can go. */
class AppSplashModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "AppSplash"

  @ReactMethod
  fun hide() {
    SplashState.ready = true
  }
}

class AppSplashPackage : ReactPackage {
  @Deprecated("Needed by the interop layer for classic native modules")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(AppSplashModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
