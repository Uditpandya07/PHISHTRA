package com.phishguard.ui.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Draws a neon shadow/glow layer behind the component.
 */
fun Modifier.neonGlow(
    color: Color,
    borderRadius: Dp = 12.dp,
    blurRadius: Dp = 8.dp,
    offsetY: Dp = 2.dp,
    offsetX: Dp = 0.dp
) = this.then(
    Modifier.drawBehind {
        drawIntoCanvas { canvas ->
            val paint = Paint()
            val frameworkPaint = paint.asFrameworkPaint()
            frameworkPaint.color = Color.Transparent.toArgb()
            frameworkPaint.setShadowLayer(
                blurRadius.toPx(),
                offsetX.toPx(),
                offsetY.toPx(),
                color.toArgb()
            )
            canvas.drawRoundRect(
                left = 0f,
                top = 0f,
                right = size.width,
                bottom = size.height,
                radiusX = borderRadius.toPx(),
                radiusY = borderRadius.toPx(),
                paint = paint
            )
        }
    }
)

/**
 * Draws a thin gradient border to simulate glassmorphic highlights using pure Compose API.
 */
fun Modifier.glassmorphicBorder(
    colors: List<Color> = listOf(Color.White.copy(alpha = 0.15f), Color.White.copy(alpha = 0.05f)),
    borderRadius: Dp = 12.dp,
    strokeWidth: Dp = 1.dp
) = this.then(
    Modifier.drawBehind {
        val strokeWidthPx = strokeWidth.toPx()
        drawRoundRect(
            brush = Brush.linearGradient(colors),
            topLeft = Offset(strokeWidthPx / 2f, strokeWidthPx / 2f),
            size = Size(size.width - strokeWidthPx, size.height - strokeWidthPx),
            cornerRadius = CornerRadius(borderRadius.toPx(), borderRadius.toPx()),
            style = Stroke(width = strokeWidthPx)
        )
    }
)
