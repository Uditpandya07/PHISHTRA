package com.phishguard.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.phishguard.ui.theme.NeonBlue
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskSafe
import kotlin.math.cos
import kotlin.math.sin

/**
 * A premium animated needle dial gauge for displaying heuristic metrics (e.g. Entropy, Similarity).
 */
@Composable
fun HeuristicGauge(
    value: Float,
    maxValue: Float,
    title: String,
    statusText: String,
    statusColor: Color,
    modifier: Modifier = Modifier,
    unitText: String = ""
) {
    val animatedValue = remember { Animatable(0f) }

    LaunchedEffect(value) {
        animatedValue.animateTo(
            targetValue = value.coerceIn(0f, maxValue),
            animationSpec = tween(durationMillis = 1000)
        )
    }

    Column(
        modifier = modifier.padding(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = title,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            color = Color.LightGray,
            modifier = Modifier.padding(bottom = 4.dp)
        )

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1.5f),
            contentAlignment = Alignment.BottomCenter
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val width = size.width
                val height = size.height
                val radius = (width / 2f) * 0.85f
                val center = Offset(width / 2f, height)

                // Define arc bounds
                val topLeft = Offset(center.x - radius, center.y - radius)
                val arcSize = Size(radius * 2, radius * 2)

                // 1. Draw Background Track Arc (180 degrees, from 180 to 360)
                drawArc(
                    color = Color.White.copy(alpha = 0.08f),
                    startAngle = 180f,
                    sweepAngle = 180f,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = 12.dp.toPx(), cap = StrokeCap.Round)
                )

                // 2. Draw Progress Glow Arc (Gradient track representing safe to critical)
                val progressSweep = (animatedValue.value / maxValue) * 180f
                drawArc(
                    brush = Brush.horizontalGradient(
                        colors = listOf(RiskSafe, NeonBlue, RiskCritical)
                    ),
                    startAngle = 180f,
                    sweepAngle = progressSweep,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = 12.dp.toPx(), cap = StrokeCap.Round)
                )

                // 3. Draw Needle (Pointer)
                val needleAngleRad = Math.toRadians((180f + progressSweep).toDouble())
                val needleLength = radius * 0.8f
                val needleTip = Offset(
                    center.x + (needleLength * cos(needleAngleRad)).toFloat(),
                    center.y + (needleLength * sin(needleAngleRad)).toFloat()
                )

                drawLine(
                    color = Color.White,
                    start = center,
                    end = needleTip,
                    strokeWidth = 3.dp.toPx(),
                    cap = StrokeCap.Round
                )

                // 4. Draw Center Pivot Hub
                drawCircle(
                    color = Color.DarkGray,
                    radius = 8.dp.toPx(),
                    center = center
                )
                drawCircle(
                    color = Color.White,
                    radius = 4.dp.toPx(),
                    center = center
                )
            }

            // Numeric score overlay
            Column(
                modifier = Modifier.padding(bottom = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = String.format("%.2f", value) + unitText,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = Color.White
                )
                Text(
                    text = statusText,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = statusColor
                )
            }
        }
    }
}
