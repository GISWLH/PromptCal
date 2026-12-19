package app.promptcal.android.data

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

data class ProcessedImage(
    val dataUrl: String,
    val thumbUrl: String,
    val bitmap: ImageBitmap,
)

object ImageUtils {
    const val MAX_IMAGES = 4
    private const val MAX_BYTES = 25 * 1024 * 1024
    private const val MAX_DIM = 1600
    private const val THUMB_DIM = 180

    suspend fun processUri(context: Context, uri: Uri): ProcessedImage? = withContext(Dispatchers.IO) {
        try {
            val rawBytes = context.contentResolver.openInputStream(uri)?.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16 * 1024)
                var total = 0
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    total += n
                    if (total > MAX_BYTES) return@withContext null
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            } ?: return@withContext null
            if (rawBytes.isEmpty()) return@withContext null

            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@withContext null

            var sampleSize = 1
            while (max(bounds.outWidth, bounds.outHeight) / sampleSize > MAX_DIM * 2) {
                sampleSize *= 2
            }

            val decoded = BitmapFactory.decodeByteArray(
                rawBytes,
                0,
                rawBytes.size,
                BitmapFactory.Options().apply { inSampleSize = sampleSize },
            ) ?: return@withContext null

            val oriented = applyExifOrientation(rawBytes, decoded)
            val fullBmp = scaleAndFlattenWhite(oriented, MAX_DIM)
            val thumbBmp = scaleAndFlattenWhite(fullBmp, THUMB_DIM)

            val fullUrl = encodeJpegDataUrl(fullBmp, 82)
            val thumbUrl = encodeJpegDataUrl(thumbBmp, 68)
            val displayBmp = thumbBmp.asImageBitmap()

            if (oriented !== decoded && oriented !== fullBmp) oriented.recycle()
            if (fullBmp !== decoded) fullBmp.recycle()
            decoded.recycle()

            ProcessedImage(
                dataUrl = fullUrl,
                thumbUrl = thumbUrl,
                bitmap = displayBmp,
            )
        } catch (_: Exception) {
            null
        }
    }

    suspend fun processUris(context: Context, uris: List<Uri>): List<ProcessedImage> =
        uris.take(MAX_IMAGES).mapNotNull { processUri(context, it) }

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
            val mime = try { context.contentResolver.getType(uri) } catch (_: Exception) { null }
            if (descIsImage || mime?.startsWith("image/") == true) {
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

    private fun applyExifOrientation(bytes: ByteArray, src: Bitmap): Bitmap {
        return try {
            val exif = ExifInterface(ByteArrayInputStream(bytes))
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
        } catch (_: Exception) {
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
