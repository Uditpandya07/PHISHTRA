package com.phishguard.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

/**
 * A premium animated-style line graph for traffic waves and anomalies.
 */
@Composable
fun LiveWaveformGraph(
    dataPoints: List<Float>,
    lineColor: Color,
    fillColor: Color,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(100.dp)
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            if (dataPoints.size < 2) return@Canvas

            val width = size.width
            val height = size.height
            val maxVal = dataPoints.maxOrNull() ?: 1f
            val minVal = dataPoints.minOrNull() ?: 0f
            val range = (maxVal - minVal).coerceAtLeast(1f)

            val xSpacing = width / (dataPoints.size - 1)

            val path = Path()
            val fillPath = Path()

            dataPoints.forEachIndexed { index, value ->
                val x = index * xSpacing
                // Scale value to fit the height of the canvas (with 10% padding top and bottom)
                val normalizedY = ((value - minVal) / range)
                val y = height - (normalizedY * height * 0.8f + height * 0.1f)

                if (index == 0) {
                    path.moveTo(x, y)
                    fillPath.moveTo(x, height)
                    fillPath.lineTo(x, y)
                } else {
                    // Draw a smooth bezier connection
                    val prevX = (index - 1) * xSpacing
                    val prevNormalizedY = ((dataPoints[index - 1] - minVal) / range)
                    val prevY = height - (prevNormalizedY * height * 0.8f + height * 0.1f)

                    val controlX1 = prevX + xSpacing / 2f
                    val controlY1 = prevY
                    val controlX2 = prevX + xSpacing / 2f
                    val controlY2 = y

                    path.cubicTo(controlX1, controlY1, controlX2, controlY2, x, y)
                    fillPath.cubicTo(controlX1, controlY1, controlX2, controlY2, x, y)
                }

                if (index == dataPoints.size - 1) {
                    fillPath.lineTo(x, height)
                    fillPath.close()
                }
            }

            // Draw gridlines
            val gridLines = 4
            for (i in 0..gridLines) {
                val gridY = (height / gridLines) * i
                drawLine(
                    color = Color.White.copy(alpha = 0.05f),
                    start = Offset(0f, gridY),
                    end = Offset(width, gridY),
                    strokeWidth = 1.dp.toPx()
                )
            }

            // 1. Draw Gradient Area under the curve
            drawPath(
                path = fillPath,
                brush = Brush.verticalGradient(
                    colors = listOf(fillColor.copy(alpha = 0.25f), Color.Transparent)
                )
            )

            // 2. Draw Stroke Line
            drawPath(
                path = path,
                color = lineColor,
                style = Stroke(width = 2.dp.toPx())
            )
        }
    }
}
