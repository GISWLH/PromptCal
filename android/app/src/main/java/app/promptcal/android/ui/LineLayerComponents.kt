package app.promptcal.android.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.content.MediaType
import androidx.compose.foundation.content.ReceiveContentListener
import androidx.compose.foundation.content.TransferableContent
import androidx.compose.foundation.content.consume
import androidx.compose.foundation.content.contentReceiver
import androidx.compose.foundation.content.hasMediaType
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import android.net.Uri
import app.promptcal.android.data.ProcessedImage
import java.time.LocalTime

val OrganicCardShape = RoundedCornerShape(topStart = 11.dp, topEnd = 14.dp, bottomEnd = 10.dp, bottomStart = 15.dp)
val OrganicPillShape = RoundedCornerShape(topStart = 18.dp, topEnd = 22.dp, bottomEnd = 17.dp, bottomStart = 24.dp)
val HighlighterShape = RoundedCornerShape(topStart = 14.dp, topEnd = 18.dp, bottomEnd = 13.dp, bottomStart = 17.dp)

@Composable
fun RisoSquiggle(
    modifier: Modifier = Modifier,
    color: Color = PcTheme.colors.c2,
) {
    Canvas(modifier = modifier.height(8.dp)) {
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(0f, h * 0.58f)
            val segs = 4
            val sw = w / segs
            for (i in 0 until segs) {
                val x0 = i * sw
                val dir = if (i % 2 == 0) -1f else 1f
                cubicTo(
                    x0 + sw * 0.30f, h * (0.58f + dir * 0.42f),
                    x0 + sw * 0.70f, h * (0.58f - dir * 0.42f),
                    x0 + sw, h * 0.58f,
                )
            }
        }
        drawPath(path, color = color, style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round))
    }
}

@Composable
fun PenCircleBadge(
    text: String,
    textColor: Color = PcTheme.colors.accent,
    circleColor: Color = PcTheme.colors.accent,
    fontSize: Float = 15f,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.size(30.dp)) {
            val sx = size.width / 40f
            val sy = size.height / 34f
            val p = Path().apply {
                moveTo(8f * sx, 22f * sy)
                cubicTo(3f * sx, 13f * sy, 11f * sx, 4f * sy, 21f * sx, 3.5f * sy)
                cubicTo(31f * sx, 3f * sy, 38f * sx, 10f * sy, 36.5f * sx, 18f * sy)
                cubicTo(35f * sx, 26f * sy, 26f * sx, 31f * sy, 17.5f * sx, 30.5f * sy)
                cubicTo(9f * sx, 30f * sy, 3.5f * sx, 24f * sy, 5f * sx, 17f * sy)
                cubicTo(6f * sx, 12f * sy, 10f * sx, 8.5f * sy, 14f * sx, 7f * sy)
            }
            drawPath(p, color = circleColor, style = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round))
        }
        Text(
            text = text,
            fontFamily = InstrumentSerif,
            fontSize = fontSize.sp,
            color = textColor,
        )
    }
}

@Composable
fun DashedRule(
    modifier: Modifier = Modifier,
    color: Color = PcTheme.colors.lineStrong,
) {
    Canvas(modifier = modifier.fillMaxWidth().height(1.dp)) {
        drawLine(
            color = color,
            start = Offset(0f, 0f),
            end = Offset(size.width, 0f),
            strokeWidth = 1.2.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
        )
    }
}

@Composable
fun CountBadge(count: Int) {
    if (count <= 0) return
    val c = PcTheme.colors
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(c.ink)
            .padding(horizontal = 7.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "$count",
            color = c.paper,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
fun SyncDot(
    online: Boolean,
    syncing: Boolean,
    hasError: Boolean,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val dotColor = when {
        !online -> c.danger
        hasError -> c.warn
        syncing -> c.accent
        else -> c.ok
    }
    val inf = rememberInfiniteTransition(label = "sync_pulse")
    val pulse by inf.animateFloat(
        initialValue = 1f,
        targetValue = 2.6f,
        animationSpec = infiniteRepeatable(tween(if (syncing) 850 else 2600), RepeatMode.Restart),
        label = "pulse",
    )
    Box(
        modifier = Modifier
            .size(26.dp)
            .clip(CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.size(18.dp)) {
            if (online) {
                val a = (1f - (pulse - 1f) / 1.6f).coerceIn(0f, 0.75f)
                drawCircle(
                    color = dotColor.copy(alpha = a),
                    radius = 3.5.dp.toPx() * pulse,
                    style = Stroke(width = 1.2.dp.toPx()),
                )
            }
            drawCircle(color = dotColor, radius = 3.8.dp.toPx())
        }
    }
}

@Composable
fun NowRingChip(
    label: String,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val now = LocalTime.now()
    val pct = ((now.hour * 60 + now.minute) / 1440f).coerceIn(0f, 1f)
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .clickable { onClick() }
            .padding(horizontal = 6.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Canvas(modifier = Modifier.size(19.dp)) {
            drawCircle(color = c.lineStrong, style = Stroke(width = 2.dp.toPx()))
            drawArc(
                color = c.c2,
                startAngle = -90f,
                sweepAngle = pct * 360f,
                useCenter = false,
                style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
            )
        }
        if (label.isNotBlank()) {
            Spacer(Modifier.width(5.dp))
            Text(
                text = label,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = c.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun EditorialTopBar(
    bigText: String,
    topCaption: String = "",
    bottomCaption: String = "",
    badgeCount: Int = 0,
    nowLabel: String = "",
    online: Boolean,
    syncing: Boolean,
    hasError: Boolean,
    onSyncClick: () -> Unit,
    onRefreshClick: () -> Unit,
    trailing: (@Composable () -> Unit)? = null,
) {
    val c = PcTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 18.dp, end = 12.dp, top = 12.dp, bottom = 6.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = bigText,
                    fontFamily = InstrumentSerif,
                    fontStyle = FontStyle.Italic,
                    fontSize = 40.sp,
                    lineHeight = 36.sp,
                    color = c.ink,
                    maxLines = 1,
                )
                if (topCaption.isNotBlank() || bottomCaption.isNotBlank()) {
                    Spacer(Modifier.width(8.dp))
                    Column(modifier = Modifier.padding(bottom = 3.dp)) {
                        if (topCaption.isNotBlank()) {
                            Text(
                                text = topCaption,
                                fontFamily = InstrumentSerif,
                                fontSize = 19.sp,
                                lineHeight = 19.sp,
                                color = c.text,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (bottomCaption.isNotBlank()) {
                            Text(
                                text = bottomCaption.uppercase(),
                                fontSize = 10.sp,
                                letterSpacing = 1.6.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = c.muted,
                                maxLines = 1,
                            )
                        }
                    }
                }
                if (badgeCount > 0) {
                    Spacer(Modifier.width(8.dp))
                    Box(modifier = Modifier.padding(bottom = 6.dp)) {
                        CountBadge(badgeCount)
                    }
                }
            }
            Spacer(Modifier.height(2.dp))
            RisoSquiggle(modifier = Modifier.width(68.dp), color = c.c2)
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(bottom = 4.dp),
        ) {
            if (nowLabel.isNotBlank()) {
                NowRingChip(label = nowLabel, onClick = onSyncClick)
            }
            trailing?.invoke()
            SyncDot(online = online, syncing = syncing, hasError = hasError, onClick = onSyncClick)
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(CircleShape)
                    .clickable { onRefreshClick() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = "Refresh",
                    tint = c.muted,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

@Composable
fun TodayStamp(label: String, onClick: () -> Unit) {
    val c = PcTheme.colors
    Box(
        modifier = Modifier
            .rotate(-4f)
            .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 9.dp, bottomEnd = 7.dp, bottomStart = 10.dp))
            .border(
                1.5.dp,
                c.accent,
                RoundedCornerShape(topStart = 6.dp, topEnd = 9.dp, bottomEnd = 7.dp, bottomStart = 10.dp),
            )
            .clickable { onClick() }
            .padding(horizontal = 9.dp, vertical = 3.dp),
    ) {
        Text(
            text = label.uppercase(),
            fontSize = 10.5.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 1.4.sp,
            color = c.accent,
        )
    }
}

@Composable
fun RoundIconBtn(icon: ImageVector, contentDescription: String, onClick: () -> Unit) {
    val c = PcTheme.colors
    Box(
        modifier = Modifier
            .size(30.dp)
            .clip(CircleShape)
            .border(1.1.dp, c.lineStrong, CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = contentDescription, tint = c.muted, modifier = Modifier.size(18.dp))
    }
}

@Composable
fun RisoSegmentedBar(
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = PcTheme.colors
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .border(1.2.dp, c.lineStrong, RoundedCornerShape(999.dp))
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEach { (key, label) ->
            val active = key == selected
            Box(
                modifier = Modifier
                    .clip(if (active) HighlighterShape else RoundedCornerShape(999.dp))
                    .background(if (active) c.c3 else Color.Transparent)
                    .clickable { onSelect(key) }
                    .padding(horizontal = 10.dp, vertical = 4.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    fontSize = 11.5.sp,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    color = if (active) c.onMark else c.muted,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
fun RisoEventChipCard(
    accent: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 5.dp, topEnd = 9.dp, bottomEnd = 6.dp, bottomStart = 10.dp)
    Box(modifier = modifier) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .offset(x = 2.5.dp, y = 2.5.dp)
                .clip(shape)
                .background(accent.copy(alpha = if (c.dark) 0.22f else 0.28f)),
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(accent.copy(alpha = if (c.dark) 0.18f else 0.15f))
                .background(c.paper.copy(alpha = 0.55f))
                .border(0.6.dp, accent.copy(alpha = 0.28f), shape)
                .clickable { onClick() },
        ) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(3.5.dp)
                    .height(38.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(accent),
            )
            Box(modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 9.dp, bottom = 9.dp)) {
                content()
            }
        }
    }
}

@Composable
fun InkTickBox(
    checked: Boolean,
    borderColor: Color = PcTheme.colors.muted,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 5.dp, topEnd = 4.dp, bottomEnd = 6.dp, bottomStart = 4.dp)
    Box(
        modifier = Modifier
            .size(19.dp)
            .clip(shape)
            .background(if (checked) c.ink else Color.Transparent)
            .border(1.6.dp, if (checked) c.ink else borderColor, shape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        if (checked) {
            Icon(
                imageVector = Icons.Rounded.Check,
                contentDescription = null,
                tint = c.paper,
                modifier = Modifier.size(13.dp),
            )
        }
    }
}

@Composable
fun GroupHeader(
    label: String,
    dashColor: Color = PcTheme.colors.c3,
    textColor: Color = PcTheme.colors.muted,
) {
    Row(
        modifier = Modifier.padding(top = 10.dp, bottom = 4.dp, start = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .width(14.dp)
                .height(3.dp)
                .rotate(-6f)
                .clip(RoundedCornerShape(2.dp))
                .background(dashColor),
        )
        Spacer(Modifier.width(7.dp))
        Text(
            text = label.uppercase(),
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 1.6.sp,
            color = textColor,
        )
    }
}

@Composable
fun RisoActionBtn(
    label: String,
    primary: Boolean = false,
    danger: Boolean = false,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 9.dp, topEnd = 12.dp, bottomEnd = 8.dp, bottomStart = 12.dp)
    val bg = when {
        !enabled -> c.field
        primary && danger -> c.danger
        primary -> c.ink
        else -> c.panelSolid
    }
    val fg = when {
        !enabled -> c.muted
        primary && danger -> Color.White
        primary -> c.paper
        danger -> c.danger
        else -> c.text
    }
    val shadowCol = when {
        !enabled -> Color.Transparent
        primary -> c.c2
        else -> c.inkLine
    }
    Box(modifier = Modifier.padding(end = 2.dp, bottom = 2.dp)) {
        if (enabled) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .offset(x = if (primary) 3.dp else 2.dp, y = if (primary) 3.dp else 2.dp)
                    .clip(shape)
                    .background(shadowCol),
            )
        }
        Row(
            modifier = Modifier
                .clip(shape)
                .background(bg)
                .border(1.2.dp, if (enabled) (if (primary && danger) c.danger else c.inkLine) else c.lineStrong, shape)
                .then(if (enabled) Modifier.clickable { onClick() } else Modifier)
                .padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(14.dp))
            }
            Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = fg, maxLines = 1)
        }
    }
}

@Composable
fun RisoSectionCard(
    title: String,
    content: @Composable () -> Unit,
) {
    val c = PcTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(OrganicCardShape)
            .background(c.panelSolid.copy(alpha = 0.88f))
            .border(1.2.dp, c.lineStrong, OrganicCardShape)
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = title,
                fontFamily = InstrumentSerif,
                fontStyle = FontStyle.Italic,
                fontSize = 21.sp,
                color = c.ink,
            )
            Spacer(Modifier.width(10.dp))
            DashedRule(modifier = Modifier.weight(1f))
        }
        Spacer(Modifier.height(10.dp))
        content()
    }
}

@Composable
fun RisoDialog(
    title: String,
    onDismiss: () -> Unit,
    footer: (@Composable () -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 18.dp, topEnd = 22.dp, bottomEnd = 17.dp, bottomStart = 24.dp)
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp)) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .offset(x = 6.dp, y = 6.dp)
                    .clip(shape)
                    .background(c.c1.copy(alpha = if (c.dark) 0.35f else 0.28f)),
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(c.panelSolid)
                    .border(1.5.dp, c.inkLine, shape)
                    .padding(18.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = title,
                        fontFamily = InstrumentSerif,
                        fontStyle = FontStyle.Italic,
                        fontSize = 26.sp,
                        color = c.ink,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .clickable { onDismiss() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Close", tint = c.muted, modifier = Modifier.size(18.dp))
                    }
                }
                Spacer(Modifier.height(10.dp))
                content()
                if (footer != null) {
                    Spacer(Modifier.height(12.dp))
                    DashedRule()
                    Spacer(Modifier.height(10.dp))
                    footer()
                }
            }
        }
    }
}

@Composable
fun RisoToastBanner(message: String, onDismiss: () -> Unit) {
    val c = PcTheme.colors
    val shape = RoundedCornerShape(topStart = 10.dp, topEnd = 13.dp, bottomEnd = 9.dp, bottomStart = 14.dp)
    Box(
        modifier = Modifier
            .rotate(-1f)
            .clickable { onDismiss() },
    ) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .offset(x = 3.dp, y = 3.dp)
                .clip(shape)
                .background(c.c2),
        )
        Box(
            modifier = Modifier
                .clip(shape)
                .background(c.ink)
                .padding(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Text(
                text = message,
                color = c.paper,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
fun OneLineArt(kind: String, caption: String) {
    val c = PcTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 28.dp, horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Canvas(modifier = Modifier.size(64.dp)) {
            val s = size.width / 64f
            val stroke = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            if (kind == "plane") {
                val p1 = Path().apply {
                    moveTo(6f * s, 34f * s)
                    lineTo(58f * s, 10f * s)
                    lineTo(44f * s, 54f * s)
                    lineTo(32f * s, 38f * s)
                    close()
                }
                val p2 = Path().apply {
                    moveTo(32f * s, 38f * s)
                    lineTo(58f * s, 10f * s)
                }
                val p3 = Path().apply {
                    moveTo(4f * s, 56f * s)
                    cubicTo(10f * s, 50f * s, 16f * s, 54f * s, 21f * s, 48f * s)
                    cubicTo(25f * s, 43f * s, 28f * s, 45f * s, 31f * s, 44f * s)
                }
                drawPath(p1, c.ink.copy(alpha = 0.7f), style = stroke)
                drawPath(p2, c.ink.copy(alpha = 0.7f), style = stroke)
                drawPath(p3, c.c2, style = stroke)
            } else {
                val cup = Path().apply {
                    moveTo(14f * s, 26f * s)
                    lineTo(44f * s, 26f * s)
                    lineTo(44f * s, 35f * s)
                    cubicTo(44f * s, 46f * s, 35f * s, 52f * s, 29f * s, 52f * s)
                    cubicTo(23f * s, 52f * s, 14f * s, 46f * s, 14f * s, 35f * s)
                    close()
                }
                val handle = Path().apply {
                    moveTo(44f * s, 30f * s)
                    cubicTo(52f * s, 30f * s, 52f * s, 42f * s, 44f * s, 42f * s)
                }
                val steam = Path().apply {
                    moveTo(25f * s, 19f * s)
                    cubicTo(22f * s, 15f * s, 28f * s, 13f * s, 25f * s, 8f * s)
                    moveTo(33f * s, 19f * s)
                    cubicTo(30f * s, 15f * s, 36f * s, 13f * s, 33f * s, 8f * s)
                }
                drawPath(cup, c.ink.copy(alpha = 0.7f), style = stroke)
                drawPath(handle, c.ink.copy(alpha = 0.7f), style = stroke)
                drawPath(steam, c.c2, style = stroke)
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(text = caption, color = c.muted, fontSize = 12.5.sp)
    }
}

@Composable
fun RisoBottomNav(
    selectedTab: Int,
    zh: Boolean,
    inboxCount: Int,
    todoCount: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = PcTheme.colors
    val items = listOf(
        Triple(0, Icons.Rounded.CalendarMonth, if (zh) "日历" else "Cal"),
        Triple(1, Icons.Rounded.Inbox, "Inbox"),
        Triple(2, Icons.Rounded.CheckCircle, if (zh) "待办" else "To-do"),
        Triple(3, Icons.Rounded.AutoAwesome, "AI"),
        Triple(4, Icons.Rounded.Settings, if (zh) "设置" else "Prefs"),
    )
    val barShape = RoundedCornerShape(topStart = 20.dp, topEnd = 24.dp, bottomEnd = 19.dp, bottomStart = 23.dp)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .offset(x = 3.dp, y = 3.dp)
                .clip(barShape)
                .background(c.c1.copy(alpha = if (c.dark) 0.24f else 0.16f)),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(barShape)
                .background(c.panelSolid.copy(alpha = 0.94f))
                .border(1.2.dp, c.inkLine, barShape)
                .padding(horizontal = 6.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            items.forEach { (idx, ico, label) ->
                val active = selectedTab == idx
                val badge = when (idx) {
                    1 -> inboxCount
                    2 -> todoCount
                    else -> 0
                }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(if (active) HighlighterShape else RoundedCornerShape(14.dp))
                        .background(if (active) c.c3 else Color.Transparent)
                        .clickable { onSelect(idx) }
                        .padding(vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box {
                            Icon(
                                imageVector = ico,
                                contentDescription = label,
                                tint = if (active) c.onMark else c.muted,
                                modifier = Modifier.size(19.dp),
                            )
                            if (badge > 0 && !active) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = 5.dp, y = (-3).dp)
                                        .size(7.dp)
                                        .clip(CircleShape)
                                        .background(c.c2),
                                )
                            }
                        }
                        Spacer(Modifier.height(1.dp))
                        Text(
                            text = label,
                            fontSize = 10.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) c.onMark else c.muted,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ImageAttachmentStrip(
    images: List<ProcessedImage>,
    onRemove: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (images.isEmpty()) return
    val c = PcTheme.colors
    LazyRow(
        modifier = modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        itemsIndexed(images) { idx, img ->
            Box(modifier = Modifier.size(62.dp)) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .align(Alignment.BottomStart)
                        .offset(x = 2.dp, y = 2.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(c.c3.copy(alpha = 0.65f)),
                )
                Image(
                    bitmap = img.bitmap,
                    contentDescription = "attachment",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(56.dp)
                        .align(Alignment.BottomStart)
                        .clip(RoundedCornerShape(9.dp))
                        .border(1.2.dp, c.inkLine, RoundedCornerShape(9.dp)),
                )
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .align(Alignment.TopEnd)
                        .clip(CircleShape)
                        .background(c.paper)
                        .border(1.2.dp, c.inkLine, CircleShape)
                        .clickable { onRemove(idx) },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Remove",
                        tint = c.ink,
                        modifier = Modifier.size(12.dp),
                    )
                }
            }
        }
    }
}

/**
 * State-based BasicTextField supporting native Android rich-content pasting (keyboard GIF/image strip,
 * screenshot clipboard paste, drag-and-drop) via Modifier.contentReceiver.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun RichContentInput(
    state: TextFieldState,
    placeholder: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = false,
    imeAction: ImeAction = ImeAction.Send,
    onSubmit: (() -> Unit)? = null,
    onImagesReceived: (List<Uri>) -> Unit,
) {
    val c = PcTheme.colors
    val currentOnImages = rememberUpdatedState(onImagesReceived)
    val listener = remember {
        object : ReceiveContentListener {
            override fun onReceive(transferableContent: TransferableContent): TransferableContent? {
                if (!transferableContent.hasMediaType(MediaType.Image)) {
                    return transferableContent
                }
                val uris = mutableListOf<Uri>()
                val remaining = transferableContent.consume { item ->
                    val u = item.uri
                    if (u != null) {
                        uris.add(u)
                        true
                    } else {
                        false
                    }
                }
                if (uris.isNotEmpty()) {
                    currentOnImages.value(uris)
                }
                return remaining
            }
        }
    }

    Box(modifier = modifier, contentAlignment = Alignment.CenterStart) {
        if (state.text.isEmpty()) {
            Text(
                text = placeholder,
                color = c.muted,
                fontSize = 13.5.sp,
                maxLines = if (singleLine) 1 else 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        BasicTextField(
            state = state,
            textStyle = TextStyle(
                color = c.text,
                fontSize = 13.5.sp,
                lineHeight = 19.sp,
            ),
            cursorBrush = SolidColor(c.accent),
            lineLimits = if (singleLine) TextFieldLineLimits.SingleLine else TextFieldLineLimits.MultiLine(1, 4),
            keyboardOptions = KeyboardOptions(imeAction = imeAction),
            onKeyboardAction = if (onSubmit != null) KeyboardActionHandler { onSubmit() } else null,
            modifier = Modifier
                .fillMaxWidth()
                .contentReceiver(listener),
        )
    }
}
