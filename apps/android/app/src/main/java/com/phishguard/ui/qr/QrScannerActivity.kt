/**
 * QR scanner activity for scanning QR codes offline.
 *
 * AGENT_ANDROID — Sprint 12: QR scanner (S12-T2)
 *
 * Uses CameraX for camera preview and ML Kit Barcode Scanning (offline model)
 * for QR code detection. Extracted URLs are passed to ScannerService for
 * local scanning.
 *
 * Features:
 * - CameraX preview with viewfinder overlay
 * - ML Kit BarcodeScanning with offline model (no cloud API)
 * - Torch/flashlight toggle for low-light scanning
 * - Gallery image import for scanning QR codes from saved images
 * - Result overlay on camera preview (green/red border + icon)
 * - Tap-on-result to open full result/warning screen
 * - "Scan Another" option without leaving the activity
 * - Haptic feedback on successful QR decode
 *
 * # Privacy
 *
 * - QR code content is scanned locally — no image or URL is uploaded.
 * - ML Kit Barcode Scanning uses the on-device model only.
 * - No network calls are made during QR scanning.
 * - Gallery images are processed in-memory and discarded after scan.
 */
package com.phishguard.ui.qr

import android.Manifest
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.graphics.YuvImage
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Log
import android.util.Size
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.FlashOff
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * Activity for scanning QR codes using the device camera or gallery images.
 *
 * Uses CameraX for camera preview and ML Kit BarcodeScanning (offline model)
 * for QR code detection. Extracted URLs are passed to ScannerService for
 * local scanning.
 */
class QrScannerActivity : ComponentActivity() {

    private val TAG = "QrScannerActivity"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val analysisExecutor = Executors.newSingleThreadExecutor()

    /** Camera reference for torch control. */
    private var camera: Camera? = null

    /** Whether the torch is currently on. */
    private var isTorchOn = false

    /** Whether a scan is currently in progress (debounce). */
    private var scanInProgress = false

    /** Whether to show the scan-another button (after a successful scan). */
    private var showScanAnother = false

    /** The last detected QR code URL (for tap-to-detail). */
    private var lastDetectedUrl: String? = null

    /** The last scan result (for overlay display). */
    private var lastScanResult: ScannerService.ScanResult? = null

    /** The last scan risk level (for overlay display). */
    private var lastRiskLevel: String? = null

    /** UI state holder for Compose recomposition. */
    data class QrUiState(
        val isCameraReady: Boolean = false,
        val isScanning: Boolean = false,
        val scanResult: ScannerService.ScanResult? = null,
        val riskLevel: String? = null,
        val errorMessage: String? = null,
        val showOverlay: Boolean = false,
        val showScanAnother: Boolean = false,
        val isTorchOn: Boolean = false,
        val isProcessingGallery: Boolean = false
    )

    private var uiState by mutableStateOf(QrUiState())

    // ── Permission launchers ──────────────────────────────────────────────────

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        if (isGranted) {
            Log.i(TAG, "Camera permission granted")
            startCamera()
        } else {
            Log.w(TAG, "Camera permission denied")
            uiState = uiState.copy(
                errorMessage = "Camera permission is required to scan QR codes. " +
                        "Please grant camera access in Settings.",
                showOverlay = true
            )
        }
    }

    /** Gallery image picker launcher. */
    private val galleryLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            processGalleryImage(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            QrScannerContent(
                uiState = uiState,
                onTorchToggle = { toggleTorch() },
                onGalleryImport = { openGallery() },
                onScanAnother = { resetForNextScan() },
                onResultTap = { openResultScreen() },
                onDismissError = { uiState = uiState.copy(errorMessage = null, showOverlay = false) },
                onDismiss = { finish() }
            )
        }

        // Check and request camera permission
        when {
            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED -> {
                startCamera()
            }
            shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) -> {
                // TODO: S12-T6 — Show permission rationale dialog before requesting
                requestPermissionLauncher.launch(Manifest.permission.CAMERA)
            }
            else -> {
                requestPermissionLauncher.launch(Manifest.permission.CAMERA)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        analysisExecutor.shutdown()
    }

    // ── Camera setup ──────────────────────────────────────────────────────────

    /**
     * Start the camera preview with QR code detection.
     */
    private fun startCamera() {
        val cameraProviderFuture = ProcessCameraProvider.getInstance(this)
        cameraProviderFuture.addListener({
            try {
                val cameraProvider = cameraProviderFuture.get()

                // Preview use case
                val preview = Preview.Builder()
                    .build()

                // Image analysis use case for QR detection
                val imageAnalysis = ImageAnalysis.Builder()
                    .setTargetResolution(Size(1280, 720))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()

                imageAnalysis.setAnalyzer(analysisExecutor) { imageProxy ->
                    processImageForQr(imageProxy)
                }

                // Select back camera
                val cameraSelector = CameraSelector.Builder()
                    .requireLensFacing(CameraSelector.LENS_FACING_BACK)
                    .build()

                // Bind to lifecycle
                camera = cameraProvider.bindToLifecycle(
                    this, cameraSelector, preview, imageAnalysis
                )

                // Update UI state
                uiState = uiState.copy(isCameraReady = true)

                Log.i(TAG, "Camera started successfully")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start camera: ${e.message}", e)
                uiState = uiState.copy(
                    errorMessage = "Failed to start camera: ${e.message}",
                    showOverlay = true
                )
            }
        }, ContextCompat.getMainExecutor(this))
    }

    // ── QR detection ──────────────────────────────────────────────────────────

    /**
     * Process a camera frame for QR code detection using ML Kit.
     */
    private fun processImageForQr(imageProxy: ImageProxy) {
        // Skip if scan is in progress (debounce)
        if (scanInProgress) return

        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }

        val inputImage = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)

        val scanner = BarcodeScanning.getClient()
        scanner.process(inputImage)
            .addOnSuccessListener { barcodes ->
                for (barcode in barcodes) {
                    if (barcode.valueType == Barcode.TYPE_URL || barcode.valueType == Barcode.TYPE_TEXT) {
                        val rawValue = barcode.rawValue ?: continue
                        val url = barcode.url?.url ?: rawValue

                        // Only process http/https URLs
                        if (url.startsWith("http://") || url.startsWith("https://")) {
                            scanInProgress = true
                            onQrCodeDetected(url)
                            break
                        } else if (barcode.valueType == Barcode.TYPE_URL && barcode.url != null) {
                            // URL type but scheme might be missing
                            val fullUrl = barcode.url!!.url ?: continue
                            if (fullUrl.startsWith("http://") || fullUrl.startsWith("https://")) {
                                scanInProgress = true
                                onQrCodeDetected(fullUrl)
                                break
                            }
                        }
                    }
                }
            }
            .addOnFailureListener { e ->
                Log.w(TAG, "Barcode detection failed: ${e.message}")
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    /**
     * Handle a detected QR code URL.
     */
    private fun onQrCodeDetected(url: String) {
        Log.i(TAG, "QR code detected: $url")

        // Trigger haptic feedback
        triggerHapticFeedback()

        // Update UI to show scanning state
        uiState = uiState.copy(isScanning = true)

        scope.launch {
            val app = PhishGuardApp.instance
            val result = app.scannerService.scanUrl(
                url,
                        ScanContext.QR_CODE
            )

            lastDetectedUrl = url
            lastScanResult = result
            lastRiskLevel = result?.riskLevel

            uiState = uiState.copy(
                isScanning = false,
                scanResult = result,
                riskLevel = result?.riskLevel,
                showOverlay = true,
                showScanAnother = true
            )

            if (result == null) {
                Log.w(TAG, "Scan returned null for QR URL: $url")
            }
        }
    }

    // ── Torch control ─────────────────────────────────────────────────────────

    /**
     * Toggle the camera torch/flashlight on/off.
     */
    private fun toggleTorch() {
        val cam = camera ?: return
        try {
            if (cam.cameraInfo.hasFlashUnit()) {
                isTorchOn = !isTorchOn
                cam.cameraControl.enableTorch(isTorchOn)
                uiState = uiState.copy(isTorchOn = isTorchOn)
                Log.i(TAG, "Torch ${if (isTorchOn) "on" else "off"}")
            } else {
                Toast.makeText(this, "No flash available on this device", Toast.LENGTH_SHORT).show()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to toggle torch: ${e.message}")
        }
    }

    // ── Gallery import ────────────────────────────────────────────────────────

    /**
     * Open the gallery to pick an image for QR scanning.
     */
    private fun openGallery() {
        galleryLauncher.launch("image/*")
    }

    /**
     * Process a gallery image for QR code detection.
     */
    private fun processGalleryImage(uri: Uri) {
        uiState = uiState.copy(isProcessingGallery = true)

        analysisExecutor.execute {
            try {
                val inputStream = contentResolver.openInputStream(uri)
                val bitmap = BitmapFactory.decodeStream(inputStream)
                inputStream?.close()

                if (bitmap == null) {
                    runOnUiThread {
                        uiState = uiState.copy(
                            isProcessingGallery = false,
                            errorMessage = "Failed to load image",
                            showOverlay = true
                        )
                    }
                    return@execute
                }

                val inputImage = InputImage.fromBitmap(bitmap, 0)
                val scanner = BarcodeScanning.getClient()

                scanner.process(inputImage)
                    .addOnSuccessListener { barcodes ->
                        var detected = false
                        for (barcode in barcodes) {
                            if (barcode.valueType == Barcode.TYPE_URL || barcode.valueType == Barcode.TYPE_TEXT) {
                                val rawValue = barcode.rawValue ?: continue
                                val url = barcode.url?.url ?: rawValue

                                if (url.startsWith("http://") || url.startsWith("https://")) {
                                    detected = true
                                    scanInProgress = true
                                    onQrCodeDetected(url)
                                    break
                                }
                            }
                        }

                        if (!detected) {
                            runOnUiThread {
                                uiState = uiState.copy(
                                    isProcessingGallery = false,
                                    errorMessage = "No QR code found in the selected image",
                                    showOverlay = true
                                )
                            }
                        }
                    }
                    .addOnFailureListener { e ->
                        runOnUiThread {
                            uiState = uiState.copy(
                                isProcessingGallery = false,
                                errorMessage = "Failed to decode QR code: ${e.message}",
                                showOverlay = true
                            )
                        }
                    }
            } catch (e: Exception) {
                Log.e(TAG, "Gallery image processing failed: ${e.message}", e)
                runOnUiThread {
                    uiState = uiState.copy(
                        isProcessingGallery = false,
                        errorMessage = "Failed to process image: ${e.message}",
                        showOverlay = true
                    )
                }
            }
        }
    }

    // ── Navigation ────────────────────────────────────────────────────────────

    /**
     * Reset the scanner for the next QR code scan.
     */
    private fun resetForNextScan() {
        scanInProgress = false
        lastDetectedUrl = null
        lastScanResult = null
        lastRiskLevel = null
        uiState = QrUiState(isCameraReady = uiState.isCameraReady, isTorchOn = uiState.isTorchOn)
    }

    /**
     * Open the full result/warning screen for the last detected URL.
     */
    private fun openResultScreen() {
        val url = lastDetectedUrl ?: return
        val result = lastScanResult ?: return

        // TODO: S13-T4 — Navigate to full ResultScreen with scan data
        // For now, we just log and stay on the scanner
        Log.i(TAG, "Opening result screen for: $url (risk: ${result.riskLevel})")
        Toast.makeText(this, "Risk Level: ${result.riskLevel}", Toast.LENGTH_SHORT).show()
    }

    // ── Haptic feedback ───────────────────────────────────────────────────────

    /**
     * Trigger haptic feedback on successful QR decode.
     */
    private fun triggerHapticFeedback() {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val manager = getSystemService(VIBRATOR_MANAGER_SERVICE) as VibratorManager
                manager.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(VIBRATOR_SERVICE) as Vibrator
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(
                    VibrationEffect.createOneShot(100, VibrationEffect.DEFAULT_AMPLITUDE)
                )
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(100)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Haptic feedback failed: ${e.message}")
        }
    }
}

// ── Compose UI ────────────────────────────────────────────────────────────────

/**
 * Main composable content for the QR scanner screen.
 *
 * Displays the camera preview with a viewfinder overlay, control buttons
 * (torch, gallery), and scan result overlay.
 */
@Composable
private fun QrScannerContent(
    uiState: QrScannerActivity.QrUiState,
    onTorchToggle: () -> Unit,
    onGalleryImport: () -> Unit,
    onScanAnother: () -> Unit,
    onResultTap: () -> Unit,
    onDismissError: () -> Unit,
    onDismiss: () -> Unit
) {
    Box(modifier = Modifier.fillMaxSize()) {
        // ── Camera preview ────────────────────────────────────────────────────
        AndroidView(
            factory = { context ->
                PreviewView(context).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    scaleType = PreviewView.ScaleType.FILL_CENTER
                }
            },
            modifier = Modifier.fillMaxSize()
        )

        // ── Viewfinder overlay ────────────────────────────────────────────────
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.3f)),
            contentAlignment = Alignment.Center
        ) {
            // Clear center area for QR scanning
            Box(
                modifier = Modifier
                    .size(250.dp)
                    .border(
                        width = 2.dp,
                        color = Color.White,
                        shape = RoundedCornerShape(12.dp)
                    )
            )

            // Hint text
            Text(
                text = "Align QR code within the frame",
                color = Color.White.copy(alpha = 0.7f),
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 120.dp)
            )
        }

        // ── Top bar with close button ─────────────────────────────────────────
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            // Close button
            IconButton(
                onClick = onDismiss,
                modifier = Modifier
                    .background(Color.Black.copy(alpha = 0.5f), CircleShape)
                    .size(40.dp)
            ) {
                Icon(
                    Icons.Default.Block,
                    contentDescription = "Close scanner",
                    tint = Color.White
                )
            }
        }

        // ── Bottom controls ───────────────────────────────────────────────────
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .padding(horizontal = 32.dp, vertical = 48.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Gallery import button
            FloatingActionButton(
                onClick = onGalleryImport,
                modifier = Modifier.size(56.dp),
                containerColor = Color.White,
                contentColor = Color.Black
            ) {
                Icon(
                    Icons.Default.Image,
                    contentDescription = "Import from gallery",
                    modifier = Modifier.size(24.dp)
                )
            }

            // Torch toggle button
            FloatingActionButton(
                onClick = onTorchToggle,
                modifier = Modifier.size(56.dp),
                containerColor = Color.White,
                contentColor = Color.Black
            ) {
                Icon(
                    if (uiState.isTorchOn) Icons.Default.FlashOn else Icons.Default.FlashOff,
                    contentDescription = if (uiState.isTorchOn) "Turn torch off" else "Turn torch on",
                    modifier = Modifier.size(24.dp)
                )
            }
        }

        // ── Gallery processing indicator ──────────────────────────────────────
        if (uiState.isProcessingGallery) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.5f)),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = Color.White)
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = "Processing image...",
                        color = Color.White,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }

        // ── Scan result overlay ───────────────────────────────────────────────
        AnimatedVisibility(
            visible = uiState.showOverlay && uiState.scanResult != null,
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            QrResultOverlay(
                scanResult = uiState.scanResult,
                qrContent = uiState.scanResult?.normalizedUrl ?: "",
                isNonUrlContent = false,
                onTapDetails = onResultTap,
                onScanAnother = onScanAnother
            )
        }

        // ── Error overlay ─────────────────────────────────────────────────────
        AnimatedVisibility(
            visible = uiState.showOverlay && uiState.errorMessage != null,
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            QrErrorOverlay(
                message = uiState.errorMessage ?: "Unknown error",
                onDismiss = onDismissError,
                modifier = Modifier.align(Alignment.Center)
            )
        }

        // ── Scanning indicator ────────────────────────────────────────────────
        if (uiState.isScanning) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.3f)),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = Color.White)
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "Scanning URL...",
                        color = Color.White,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }
    }
}

/**
 * Error overlay displayed when an error occurs during QR scanning.
 */
@Composable
private fun QrErrorOverlay(
    message: String,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier
            .fillMaxWidth()
            .padding(32.dp),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = Color.Black.copy(alpha = 0.85f)
        )
    ) {
        Column(
            modifier = Modifier.padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                Icons.Default.Warning,
                contentDescription = null,
                tint = RiskCritical,
                modifier = Modifier.size(48.dp)
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(16.dp))
            Button(
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Dismiss")
            }
        }
    }
}
