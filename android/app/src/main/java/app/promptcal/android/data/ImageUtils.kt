package app.promptcal.android.data

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import kotlin.math.max
import kotlin.math.roundToInt

data class ProcessedImage(
    val dataUrl: String,
    val thumbUrl: String,
    val bitmap: ImageBitmap,
)

data class ImageBatchResult(
    val images: List<ProcessedImage>,
    val errors: List<String>,
)

object ImageUtils {
    private const val TAG = "PromptCalImg"
    const val MAX_IMAGES = 4
    private const val MAX_DISK_BYTES = 120L * 1024L * 1024L
    private const val MAX_DIM = 1600
    private const val THUMB_DIM = 180

    suspend fun processUrisWithReport(context: Context, uris: List<Uri>): ImageBatchResult =
        withContext(Dispatchers.IO) {
            val images = mutableListOf<ProcessedImage>()
            val errors = mutableListOf<String>()
            for (uri in uris.take(MAX_IMAGES)) {
                val (img, err) = processUriDetailed(context, uri)
                if (img != null) images.add(img)
                else if (err != null) errors.add(err)
            }
            ImageBatchResult(images = images, errors = errors)
        }

    suspend fun processUris(context: Context, uris: List<Uri>): List<ProcessedImage> =
        processUrisWithReport(context, uris).images

    suspend fun processUri(context: Context, uri: Uri): ProcessedImage? =
        withContext(Dispatchers.IO) { processUriDetailed(context, uri).first }

    private fun processUriDetailed(context: Context, uri: Uri): Pair<ProcessedImage?, String?> {
        val mime = try { context.contentResolver.getType(uri) } catch (_: Throwable) { null }
        val errs = mutableListOf<String>()

        // Stage 1 (API 28+): direct ImageDecoder handles HEIC/HEIF/AVIF, Motion Photos,
        // 10-bit Ultra-HDR Gainmaps, and applies EXIF orientation automatically.
        var decoded: Bitmap? = null
        var alreadyOriented = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                val src = ImageDecoder.createSource(context.contentResolver, uri)
                decoded = decodeWithImageDecoder(src)
                alreadyOriented = true
            } catch (t: Throwable) {
                if (t is OutOfMemoryError) System.gc()
                errs.add("s1:${t.javaClass.simpleName}:${t.message?.take(90)}")
            }
        }

        // Stage 2 Fallback: stream via typed asset descriptor / asset descriptor / input stream
        // into a seekable cache temp file (handles virtual/cloud picker URIs, pipes, API 26-27).
        var tmpFile: File? = null
        if (decoded == null) {
            try {
                val stream = openBestStream(context, uri)
                    ?: throw IllegalStateException("openInputStream returned null")
                tmpFile = File.createTempFile("pc_img_", ".tmp", context.cacheDir)
                stream.use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buf = ByteArray(32 * 1024)
                        var total = 0L
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            total += n
                            if (total > MAX_DISK_BYTES) {
                                throw IllegalStateException("image exceeds 120MB disk cap")
                            }
                            output.write(buf, 0, n)
                        }
                        if (total <= 0L) throw IllegalStateException("empty image stream")
                    }
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    try {
                        decoded = decodeWithImageDecoder(ImageDecoder.createSource(tmpFile))
                        alreadyOriented = true
                    } catch (t: Throwable) {
                        if (t is OutOfMemoryError) System.gc()
                        errs.add("s2d:${t.javaClass.simpleName}:${t.message?.take(90)}")
                    }
                }

                if (decoded == null) {
                    val path = tmpFile.absolutePath
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeFile(path, bounds)
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                        throw IllegalStateException("unrecognized image bounds (${bounds.outWidth}x${bounds.outHeight})")
                    }
                    var sampleSize = 1
                    while (max(bounds.outWidth, bounds.outHeight) / sampleSize > MAX_DIM * 2) {
                        sampleSize *= 2
                    }
                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = sampleSize
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                    }
                    val rawBmp = BitmapFactory.decodeFile(path, opts)
                        ?: throw IllegalStateException("BitmapFactory.decodeFile returned null")
                    decoded = applyExifOrientation(path, rawBmp)
                    if (decoded !== rawBmp) rawBmp.recycle()
                    alreadyOriented = true
                }
            } catch (t: Throwable) {
                if (t is OutOfMemoryError) System.gc()
                errs.add("s2:${t.javaClass.simpleName}:${t.message?.take(120)}")
            } finally {
                tmpFile?.let { runCatching { it.delete() } }
            }
        }

        if (decoded == null) {
            val diag = "uri=${uri.scheme}://${uri.authority} mime=${mime ?: "null"} err=${errs.joinToString("; ")}"
            Log.w(TAG, diag)
            return null to diag
        }

        return try {
            val bmp = decoded!!
            val fullBmp = scaleAndFlattenWhite(bmp, MAX_DIM)
            val thumbBmp = scaleAndFlattenWhite(fullBmp, THUMB_DIM)
            val fullUrl = encodeJpegDataUrl(fullBmp, 82)
            val thumbUrl = encodeJpegDataUrl(thumbBmp, 68)
            val displayBmp = thumbBmp.asImageBitmap()

            if (fullBmp !== bmp) fullBmp.recycle()
            bmp.recycle()
            if (!alreadyOriented) {
                // kept for clarity: both stages handle orientation
            }
            ProcessedImage(
                dataUrl = fullUrl,
                thumbUrl = thumbUrl,
                bitmap = displayBmp,
            ) to null
        } catch (t: Throwable) {
            if (t is OutOfMemoryError) System.gc()
            val diag = "uri=${uri.scheme}://${uri.authority} mime=${mime ?: "null"} enc=${t.javaClass.simpleName}:${t.message?.take(120)}"
            Log.w(TAG, diag)
            null to diag
        }
    }

    private fun decodeWithImageDecoder(src: ImageDecoder.Source): Bitmap {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            throw UnsupportedOperationException("ImageDecoder requires API 28+")
        }
        return ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.memorySizePolicy = ImageDecoder.MEMORY_POLICY_LOW_RAM
            decoder.isMutableRequired = false
            runCatching {
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            }
            val w = info.size.width
            val h = info.size.height
            val longest = max(w, h)
            if (longest > MAX_DIM) {
                val scale = MAX_DIM.toFloat() / longest.toFloat()
                decoder.setTargetSize(
                    max(1, (w * scale).roundToInt()),
                    max(1, (h * scale).roundToInt()),
                )
            }
        }
    }

    private fun openBestStream(context: Context, uri: Uri): InputStream? {
        val cr = context.contentResolver
        try {
            cr.openTypedAssetFileDescriptor(uri, "image/*", null)?.let { return it.createInputStream() }
        } catch (_: Throwable) {
            // Fall through to generic asset descriptor / stream
        }
        try {
            cr.openAssetFileDescriptor(uri, "r")?.let { return it.createInputStream() }
        } catch (_: Throwable) {
            // Fall through to openInputStream
        }
        return cr.openInputStream(uri)
    }

    fun getClipboardImageUris(context: Context): List<Uri> {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return emptyList()
        val clip = cm.primaryClip ?: return emptyList()
        val out = mutableListOf<Uri>()
        val descIsImage = clip.description?.let { desc ->
            (0 until desc.mimeTypeCount).any { desc.getMimeType(it).startsWith("image/") }
        } == true
        for (i in 0 until clip.itemCount) {
            if (out.size >= MAX_IMAGES) break
            val uri = clip.getItemAt(i).uri ?: continue
            val mime = try { context.contentResolver.getType(uri) } catch (_: Throwable) { null }
            if (descIsImage || uri.scheme == "content" || mime?.startsWith("image/") == true) {
                out.add(uri)
            }
        }
        return out
    }

    fun decodeDataUrlBitmap(dataUrl: String): ImageBitmap? = try {
        val comma = dataUrl.indexOf(',')
        if (comma < 0) null
        else {
            val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }
    } catch (_: Exception) {
        null
    }

    private fun applyExifOrientation(path: String, src: Bitmap): Bitmap {
        return try {
            val exif = ExifInterface(path)
            val orientation = exif.getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
            val m = Matrix()
            when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.postScale(-1f, 1f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.postScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> {
                    m.postRotate(90f)
                    m.postScale(-1f, 1f)
                }
                ExifInterface.ORIENTATION_TRANSVERSE -> {
                    m.postRotate(270f)
                    m.postScale(-1f, 1f)
                }
                else -> return src
            }
            Bitmap.createBitmap(src, 0, 0, src.width, src.height, m, true)
        } catch (_: Throwable) {
            src
        }
    }

    private fun scaleAndFlattenWhite(src: Bitmap, maxSide: Int): Bitmap {
        val w0 = max(1, src.width)
        val h0 = max(1, src.height)
        val scale = (maxSide.toFloat() / max(w0, h0).toFloat()).coerceAtMost(1f)
        val w = max(1, (w0 * scale).roundToInt())
        val h = max(1, (h0 * scale).roundToInt())
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        canvas.drawColor(Color.WHITE)
        val dst = android.graphics.Rect(0, 0, w, h)
        canvas.drawBitmap(src, null, dst, android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        return out
    }

    private fun encodeJpegDataUrl(bmp: Bitmap, quality: Int): String {
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        return "data:image/jpeg;base64,$b64"
    }
}
