package expo.modules.hardwarescanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * The barcode engine built into Urovo handhelds (DT50 and family). While a screen is listening, a
 * squeeze of the trigger sends the barcode here instead of typing it into whatever has the focus;
 * when the screen stops listening, or the app leaves the front, the device's own setting comes back.
 *
 * The scanner class is part of the device's system image, so it's reached by name: on any other
 * phone it isn't there and isAvailable is false.
 */
class HardwareScannerModule : Module() {
  private var scanner: Any? = null
  private var receiver: BroadcastReceiver? = null
  private var listening = false
  private var sounds: SoundPool? = null
  private var beep = 0

  override fun definition() = ModuleDefinition {
    Name("HardwareScanner")
    Events("onScan")

    Function("isAvailable") { available }

    // Fires the scan beam from a button on screen, the same as the trigger.
    Function("trigger") {
      receiver != null && call("stopDecode") != null && call("startDecode") == true
    }

    OnStartObserving("onScan") {
      listening = true
      start()
    }
    OnStopObserving("onScan") {
      listening = false
      stop()
    }
    OnActivityEntersForeground { if (listening) start() }
    OnActivityEntersBackground { stop() }
    OnDestroy {
      stop()
      sounds?.release()
      sounds = null
    }
  }

  private val available: Boolean by lazy {
    Build.MANUFACTURER.equals("UROVO", ignoreCase = true) &&
      runCatching { Class.forName(SCAN_MANAGER) }.isSuccess
  }

  @Synchronized
  private fun start() {
    val context = appContext.reactContext
    if (!available || receiver != null || context == null) return
    if (scanner == null) {
      scanner = runCatching { Class.forName(SCAN_MANAGER).getDeclaredConstructor().newInstance() }
        .onFailure { Log.w(TAG, "The scanner service didn't answer", it) }
        .getOrNull() ?: return
    }
    if (call("getScannerState") != true) call("openScanner")
    loadBeep()

    val mode = call("getOutputMode") as? Int
    if (mode != null && mode != MODE_INTENT) {
      // Written down, not just remembered: if the app is killed mid-pick, the next run still puts it back.
      store(context).edit().putInt(MODE_BEFORE, mode).apply()
      call("switchOutputMode", MODE_INTENT)
    }
    val (action, tag) = intentNames()
    val next = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val code = intent.getStringExtra(tag)?.trim().orEmpty()
        // The app decides what the code means; here it only has to be a sane length.
        if (code.isEmpty() || code.length > MAX_LENGTH) return
        beepIfQuiet(context)
        sendEvent("onScan", bundleOf("code" to code))
      }
    }
    // Not exported: the scan service runs as the Android system, which still gets through, and no
    // other app on the device can pretend to be the scanner.
    ContextCompat.registerReceiver(context, next, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
    receiver = next
  }

  @Synchronized
  private fun stop() {
    val current = receiver ?: return
    receiver = null
    call("stopDecode")
    runCatching { appContext.reactContext?.unregisterReceiver(current) }
    val saved = appContext.reactContext?.let(::store) ?: return
    if (saved.contains(MODE_BEFORE)) {
      call("switchOutputMode", saved.getInt(MODE_BEFORE, MODE_INTENT))
      saved.edit().remove(MODE_BEFORE).apply()
    }
  }

  private fun store(context: Context) = context.getSharedPreferences(TAG, Context.MODE_PRIVATE)

  /** The handheld's own scan beep, from its system image. */
  private fun loadBeep() {
    if (sounds != null) return
    val file = BEEPS.map(::File).firstOrNull { it.canRead() } ?: return
    val pool = SoundPool.Builder()
      .setMaxStreams(2)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      .build()
    beep = pool.load(file.path, 1)
    sounds = pool
  }

  /**
   * The device beeps on every good read, but at the ringtone's volume: with the ringer on vibrate or
   * turned down it's silent. Then the same beep plays here instead, at the media volume.
   */
  private fun beepIfQuiet(context: Context) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val heard = audio.ringerMode == AudioManager.RINGER_MODE_NORMAL &&
      audio.getStreamVolume(AudioManager.STREAM_RING) > 0 && beepSetting() != 0
    if (!heard) sounds?.play(beep, 1f, 1f, 1, 0, 1f)
  }

  /** 0 is off; null when the device doesn't say. */
  private fun beepSetting(): Int? = runCatching {
    (scanner!!.javaClass.getMethod("getParameterInts", IntArray::class.java)
      .invoke(scanner, intArrayOf(GOOD_READ_BEEP_ENABLE)) as? IntArray)?.firstOrNull()
  }.getOrNull()

  /** The broadcast's name and field, as this device is set up (they can be changed in its settings). */
  private fun intentNames(): Pair<String, String> {
    val names = runCatching {
      scanner!!.javaClass
        .getMethod("getParameterString", IntArray::class.java)
        .invoke(scanner, intArrayOf(INTENT_ACTION_NAME, INTENT_STRING_TAG)) as? Array<*>
    }.getOrNull()
    val action = (names?.getOrNull(0) as? String)?.takeIf { it.isNotBlank() } ?: DEFAULT_ACTION
    val tag = (names?.getOrNull(1) as? String)?.takeIf { it.isNotBlank() } ?: DEFAULT_TAG
    return action to tag
  }

  private fun call(method: String, argument: Int? = null): Any? {
    val target = scanner ?: return null
    return runCatching {
      if (argument == null) target.javaClass.getMethod(method).invoke(target)
      else target.javaClass.getMethod(method, Int::class.javaPrimitiveType).invoke(target, argument)
    }.onFailure { Log.w(TAG, "$method failed", it) }.getOrNull()
  }

  private companion object {
    const val TAG = "HardwareScanner"
    const val SCAN_MANAGER = "android.device.ScanManager"
    const val MODE_INTENT = 0
    const val MODE_BEFORE = "outputModeBefore"
    const val MAX_LENGTH = 128
    // android.device.scanner.configuration.PropertyID
    const val GOOD_READ_BEEP_ENABLE = 9
    const val INTENT_ACTION_NAME = 200000
    const val INTENT_STRING_TAG = 200002
    const val DEFAULT_ACTION = "android.intent.ACTION_DECODE_DATA"
    const val DEFAULT_TAG = "barcode_string"
    val BEEPS = listOf("/system/etc/Scan_buzzer.ogg", "/system/etc/Scan_new.ogg")
  }
}
