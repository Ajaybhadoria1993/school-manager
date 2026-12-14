package com.educentrex.parent

import android.os.Build
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  // ReactActivity only routes back presses through the OnBackPressedDispatcher
  // on API 36+. With enableOnBackInvokedCallback="true", API 33-35 never calls
  // onBackPressed(), so back would always close the app. This fills the gap.
  private val legacyBackCallback =
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          isEnabled = false
          onBackPressed()
          isEnabled = true
        }
      }

  override fun onCreate(savedInstanceState: Bundle?) {
    // The launch window stays until JS has finished bootstrap(). 5 s safety cap.
    val startedAt = System.currentTimeMillis()
    installSplashScreen().setKeepOnScreenCondition {
      !SplashState.ready && System.currentTimeMillis() - startedAt < 5000
    }
    // null: never restore screens from a killed process (react-native-screens requirement).
    super.onCreate(null)
    if (Build.VERSION.SDK_INT < 36) {
      onBackPressedDispatcher.addCallback(this, legacyBackCallback)
    }
  }

  override fun invokeDefaultOnBackPressed() {
    val wasEnabled = legacyBackCallback.isEnabled
    legacyBackCallback.isEnabled = false
    super.invokeDefaultOnBackPressed()
    legacyBackCallback.isEnabled = wasEnabled
  }

  override fun getMainComponentName(): String = "EducentrexParentApp"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
