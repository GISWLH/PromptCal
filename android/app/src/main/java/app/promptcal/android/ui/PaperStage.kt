package app.promptcal.android.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Deterministic PRNG matching desktop art.ts mulberry32.
 */
private class Mulberry(seed: Int) {
    private var a: UInt = seed.toUInt()
    fun next(): Float {
        a += 0x6D2B79F5u
        var t = a
        t = (t xor (t shr 15)) * (t or 1u)
        t = t xor (t + (t xor (t shr 7)) * (t or 61u))
        return ((t xor (t shr 14)).toDouble() / 4294967296.0).toFloat()
    }
}

private fun onRoundRect(
    x: Float,
    y: Float,
    w: Float,
    h: Float,
    r: Float,
    sIn: Float,
): FloatArray {
    var s = sIn
    val ew = w - 2f * r
    val eh = h - 2f * r
    val q = (PI * r / 2.0).toFloat()
    val segs = floatArrayOf(ew, q, eh, q, ew, q, eh, q)
    var i = 0
    while (i < 7 && s > segs[i]) {
        s -= segs[i]
        i++
    }
    fun arc(cx: Float, cy: Float, a0: Float): FloatArray {
        val a = a0 + s / r
        return floatArrayOf(cx + cos(a) * r, cy + sin(a) * r, cos(a), sin(a))
    }
    return when (i) {
        0 -> floatArrayOf(x + r + s, y, 0f, -1f)
        1 -> arc(x + w - r, y + r, (-PI / 2.0).toFloat())
        2 -> floatArrayOf(x + w, y + r + s, 1f, 0f)
        3 -> arc(x + w - r, y + h - r, 0f)
        4 -> floatArrayOf(x + w - r - s, y + h, 0f, 1f)
        5 -> arc(x + r, y + h - r, (PI / 2.0).toFloat())
        6 -> floatArrayOf(x, y + h - r - s, -1f, 0f)
        else -> arc(x + r, y + r, PI.toFloat())
    }
}

private fun buildWobblyRectPath(
    x: Float,
    y: Float,
    w: Float,
    h: Float,
    r: Float,
    amp: Float,
    seed: Int,
    step: Float = 52f,
): Path {
    val rnd = Mulberry(seed)
    val P = 2f * (w - 2f * r) + 2f * (h - 2f * r) + (2.0 * PI * r).toFloat()
    val harmonics = intArrayOf(1, 2, 3, 5, 8, 13)
    val waveK = IntArray(harmonics.size)
    val wavePh = FloatArray(harmonics.size)
    val waveA = FloatArray(harmonics.size)
    var sum = 0f
    for (i in harmonics.indices) {
        val k = harmonics[i]
        waveK[i] = k + floor(P / 900f).toInt() * k
        wavePh[i] = rnd.next() * (2.0 * PI).toFloat()
        waveA[i] = (rnd.next() * 0.6f + 0.4f) / sqrt(k.toFloat())
        sum += waveA[i]
    }
    val n = max(24, (P / step).roundToInt())
    val pts = Array(n) { i ->
        val s = (i.toFloat() / n) * P
        val p = onRoundRect(x, y, w, h, r, s)
        var o = 0f
        for (j in harmonics.indices) {
            o += waveA[j] * sin((s / P) * (2.0 * PI).toFloat() * waveK[j] + wavePh[j])
        }
        o = (o / sum) * amp
        Offset(p[0] + p[2] * o, p[1] + p[3] * o)
    }

    val path = Path()
    fun pt(i: Int): Offset = pts[(i + n) % n]
    path.moveTo(pt(0).x, pt(0).y)
    for (i in 0 until n) {
        val p0 = pt(i - 1)
        val p1 = pt(i)
        val p2 = pt(i + 1)
        val p3 = pt(i + 2)
        val c1x = p1.x + (p2.x - p0.x) / 6f
        val c1y = p1.y + (p2.y - p0.y) / 6f
        val c2x = p2.x - (p3.x - p1.x) / 6f
        val c2y = p2.y - (p3.y - p1.y) / 6f
        path.cubicTo(c1x, c1y, c2x, c2y, p2.x, p2.y)
    }
    path.close()
    return path
}

// Lightweight seeded 2D value noise + fbm for topographic contours.
private fun hash2(ix: Int, iy: Int, seed: Int): Float {
    var h = ix * 374761393 + iy * 668265263 + seed * 1442695041
    h = (h xor (h shr 13)) * 1274126177
    h = h xor (h shr 16)
    return (h and 0x7FFFFFFF).toFloat() / 2147483647f
}

private fun valueNoise(x: Float, y: Float, seed: Int): Float {
    val ix = floor(x).toInt()
    val iy = floor(y).toInt()
    val fx = x - ix
    val fy = y - iy
    val ux = fx * fx * (3f - 2f * fx)
    val uy = fy * fy * (3f - 2f * fy)
    val a = hash2(ix, iy, seed)
    val b = hash2(ix + 1, iy, seed)
    val c = hash2(ix, iy + 1, seed)
    val d = hash2(ix + 1, iy + 1, seed)
    val ab = a + (b - a) * ux
    val cd = c + (d - c) * ux
    return ab + (cd - ab) * uy
}

private fun fbm(x: Float, y: Float, seed: Int): Float {
    var s = 0f
    var amp = 0.5f
    var px = x
    var py = y
    for (i in 0 until 3) {
        s += valueNoise(px, py, seed + i * 31) * amp
        val nx = (0.8f * px + 0.6f * py) * 2.02f
        val ny = (-0.6f * px + 0.8f * py) * 2.02f
        px = nx
        py = ny
        amp *= 0.5f
    }
    return s / 0.875f
}

private data class ContourSeg(val x1: Float, val y1: Float, val x2: Float, val y2: Float, val isIndex: Boolean)

private fun buildContours(cols: Int, rows: Int, seed: Int, phase: Float): List<ContourSeg> {
    val grid = Array(rows + 1) { r ->
        FloatArray(cols + 1) { c ->
            val u = c.toFloat() / cols * 2.1f
            val v = r.toFloat() / rows * 3.4f
            val wx = fbm(u + phase, v, seed)
            val wy = fbm(u + 3.7f, v - phase * 0.8f, seed + 17)
            fbm(u + wx * 1.4f, v + wy * 1.4f, seed + 53) * 9.5f
        }
    }
    val segs = ArrayList<ContourSeg>(600)
    val levels = 1..9
    for (level in levels) {
        val isIndex = level % 3 == 0
        val lv = level.toFloat()
        for (r in 0 until rows) {
            for (c in 0 until cols) {
                val v0 = grid[r][c]
                val v1 = grid[r][c + 1]
                val v2 = grid[r + 1][c + 1]
                val v3 = grid[r + 1][c]
                var mask = 0
                if (v0 >= lv) mask = mask or 1
                if (v1 >= lv) mask = mask or 2
                if (v2 >= lv) mask = mask or 4
                if (v3 >= lv) mask = mask or 8
                if (mask == 0 || mask == 15) continue

                val x0 = c.toFloat() / cols
                val y0 = r.toFloat() / rows
                val dx = 1f / cols
                val dy = 1f / rows

                fun lerpT(a: Float, b: Float): Float {
                    val d = b - a
                    return if (kotlin.math.abs(d) < 1e-5f) 0.5f else ((lv - a) / d).coerceIn(0f, 1f)
                }

                val top = Offset(x0 + lerpT(v0, v1) * dx, y0)
                val right = Offset(x0 + dx, y0 + lerpT(v1, v2) * dy)
                val bottom = Offset(x0 + lerpT(v3, v2) * dx, y0 + dy)
                val left = Offset(x0, y0 + lerpT(v0, v3) * dy)

                fun add(a: Offset, b: Offset) {
                    segs.add(ContourSeg(a.x, a.y, b.x, b.y, isIndex))
                }
                when (mask) {
                    1, 14 -> add(left, top)
                    2, 13 -> add(top, right)
                    3, 12 -> add(left, right)
                    4, 11 -> add(right, bottom)
                    5 -> { add(left, bottom); add(top, right) }
                    6, 9 -> add(top, bottom)
                    7, 8 -> add(left, bottom)
                    10 -> { add(left, top); add(right, bottom) }
                }
            }
        }
    }
    return segs
}

private data class MoteSpec(val x: Float, val y: Float, val r: Float, val kind: Int, val colorIdx: Int, val alpha: Float)

private fun buildMotes(seed: Int): List<MoteSpec> {
    val rnd = Mulberry(seed + 21)
    return List(26) {
        MoteSpec(
            x = rnd.next(),
            y = rnd.next(),
            r = 1.4f + rnd.next() * 2.6f,
            kind = (rnd.next() * 4f).toInt().coerceIn(0, 3),
            colorIdx = (rnd.next() * 4f).toInt().coerceIn(0, 3),
            alpha = 0.28f + rnd.next() * 0.36f,
        )
    }
}

/**
 * The signature PromptCal "Line & Layer" backdrop:
 * peeking Riso sun under a hand-cut wobbly paper sheet, translucent ink blobs,
 * optional topographic contours, floating ink motes, and double hand-drawn ink edges.
 */
@Composable
fun PaperStage(
    artSeed: Int,
    contoursEnabled: Boolean,
    motion: String,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val c = PcTheme.colors
    val infinite = rememberInfiniteTransition(label = "stage_drift")
    val drift by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = if (motion == "calm") 56_000 else 28_000,
                easing = LinearEasing,
            ),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "drift",
    )
    val activeDrift = if (motion == "off") 0f else drift

    val contourSegs = remember(artSeed, contoursEnabled) {
        if (contoursEnabled) buildContours(cols = 26, rows = 44, seed = artSeed, phase = 0f) else emptyList()
    }
    val motes = remember(artSeed) { buildMotes(artSeed) }
    val sunSeedOffset = remember(artSeed) { Mulberry(artSeed + 9).next() }

    Box(modifier = modifier.fillMaxSize().background(c.deskBg)) {
        // Subtle ambient desktop wash behind the paper sheet
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        colors = listOf(
                            c.c1.copy(alpha = if (c.dark) 0.16f else 0.32f),
                            c.deskBg,
                        ),
                        center = Offset(200f, 300f),
                        radius = 1200f,
                    ),
                ),
        )

        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val inset = 6.dp.toPx()
            val sw = (w - 2f * inset).coerceAtLeast(60f)
            val sh = (h - 2f * inset).coerceAtLeast(60f)
            val radius = 24.dp.toPx()
            val amp = 3.2.dp.toPx()

            val paperPath = buildWobblyRectPath(inset, inset, sw, sh, radius, amp, artSeed)
            val edge2Path = buildWobblyRectPath(inset + 1.5.dp.toPx(), inset - 1.dp.toPx(), sw - 1.dp.toPx(), sh + 1.dp.toPx(), radius + 1.dp.toPx(), amp * 0.85f, artSeed + 11, step = 64f)

            // 1. Peeking Riso sun behind the top-right edge of the paper
            val sunX = inset + sw - 48.dp.toPx() - sunSeedOffset * 52.dp.toPx()
            val sunY = inset + 7.dp.toPx() + (activeDrift - 0.5f) * 3.dp.toPx()
            drawCircle(color = c.c3, radius = 17.dp.toPx(), center = Offset(sunX, sunY))

            // 2. Main paper sheet fill
            drawPath(paperPath, color = c.paper)

            // 3. Clipped artwork inside the paper sheet
            clipPath(paperPath) {
                val blobShift = (activeDrift - 0.5f) * 14.dp.toPx()
                val alphaScale = if (c.dark) 0.55f else 1f
                // Soft Riso ink blobs
                drawCircle(
                    color = c.c3.copy(alpha = 0.16f * alphaScale),
                    radius = w * 0.34f,
                    center = Offset(w * 0.92f + blobShift * 0.6f, h * 0.04f - blobShift * 0.4f),
                )
                drawCircle(
                    color = c.c1.copy(alpha = 0.08f * alphaScale),
                    radius = w * 0.42f,
                    center = Offset(w * 0.06f - blobShift * 0.5f, h * 0.94f + blobShift * 0.3f),
                )
                drawCircle(
                    color = c.c2.copy(alpha = 0.085f * alphaScale),
                    radius = w * 0.28f,
                    center = Offset(w * 0.82f - blobShift * 0.4f, h * 0.92f - blobShift * 0.5f),
                )
                // Small teal ring accent
                drawCircle(
                    color = c.c4.copy(alpha = 0.38f * alphaScale),
                    radius = w * 0.065f,
                    center = Offset(w * 0.28f + blobShift * 0.5f, h * 0.11f),
                    style = Stroke(width = 1.3.dp.toPx()),
                )

                // Topographic contour lines
                if (contourSegs.isNotEmpty()) {
                    val minorColor = (if (c.dark) Color(0xFFEAE5DB) else c.ink).copy(alpha = if (c.dark) 0.085f else 0.065f)
                    val majorColor = c.c1.copy(alpha = if (c.dark) 0.20f else 0.15f)
                    val minorW = 0.8.dp.toPx()
                    val majorW = 1.15.dp.toPx()
                    for (seg in contourSegs) {
                        drawLine(
                            color = if (seg.isIndex) majorColor else minorColor,
                            start = Offset(inset + seg.x1 * sw, inset + seg.y1 * sh),
                            end = Offset(inset + seg.x2 * sw, inset + seg.y2 * sh),
                            strokeWidth = if (seg.isIndex) majorW else minorW,
                            cap = StrokeCap.Round,
                        )
                    }
                }

                // Seeded ink motes
                val paletteArr = arrayOf(c.c1, c.c2, c.c3, c.c4)
                for (m in motes) {
                    val col = (if (m.kind == 3) c.ink else paletteArr[m.colorIdx]).copy(alpha = m.alpha * alphaScale)
                    val cx = inset + m.x * sw
                    val cy = inset + m.y * sh + (activeDrift - 0.5f) * 6.dp.toPx() * (if (m.kind % 2 == 0) 1f else -1f)
                    val rr = m.r.dp.toPx()
                    when (m.kind) {
                        0 -> drawCircle(col, rr, Offset(cx, cy))
                        1 -> drawCircle(col, rr + 1.2.dp.toPx(), Offset(cx, cy), style = Stroke(1.dp.toPx()))
                        2 -> {
                            val s = rr + 1.4.dp.toPx()
                            drawLine(col, Offset(cx - s, cy), Offset(cx + s, cy), strokeWidth = 1.dp.toPx())
                            drawLine(col, Offset(cx, cy - s), Offset(cx, cy + s), strokeWidth = 1.dp.toPx())
                        }
                        else -> {
                            val s = rr + 1.5.dp.toPx()
                            drawLine(col, Offset(cx - s, cy - s * 0.6f), Offset(cx + s, cy + s * 0.6f), strokeWidth = 1.dp.toPx())
                        }
                    }
                }
            }

            // 4. Double hand-drawn ink border around the paper sheet
            drawPath(
                paperPath,
                color = c.ink.copy(alpha = 0.62f),
                style = Stroke(width = 1.15.dp.toPx()),
            )
            drawPath(
                edge2Path,
                color = c.c1.copy(alpha = 0.50f),
                style = Stroke(width = 0.9.dp.toPx()),
            )
        }

        content()
    }
}
