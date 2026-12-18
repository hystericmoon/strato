package com.example.ui.components

import android.graphics.RuntimeShader
import android.os.Build
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.contentColorFor
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Premultiplied-alpha AGSL optical sheen shader for Android 13+.
 * Draws subtle directional top-left specular light catch and soft edge refraction
 * strictly behind the card content and inside the clipped surface shape.
 */
private const val LIQUID_GLASS_SHEEN_AGSL = """
    uniform float2 resolution;
    uniform half4 tintColor;
    uniform half4 rimColor;

    half4 main(float2 fragCoord) {
        float2 uv = fragCoord / max(resolution, float2(1.0, 1.0));
        float topLeftGlow = smoothstep(0.95, 0.0, uv.x * 0.55 + uv.y * 0.85);
        float edgeDist = length((uv - float2(0.5, 0.5)) * float2(1.1, 1.25));
        float edgeCatch = smoothstep(0.45, 0.95, edgeDist);

        half tintAlpha = clamp(tintColor.a * (0.25 + 0.45 * topLeftGlow), 0.0, 0.16);
        half specAlpha = clamp(rimColor.a * (topLeftGlow * 0.40 + edgeCatch * 0.18), 0.0, 0.20);

        half3 rgb = rimColor.rgb * specAlpha + tintColor.rgb * tintAlpha * (1.0 - specAlpha);
        half outAlpha = clamp(specAlpha + tintAlpha * (1.0 - specAlpha), 0.0, 0.28);
        return half4(rgb, outAlpha);
    }
"""

/**
 * Native Jetpack Compose Liquid Glass optical surface layered cleanly on top of
 * Material 3 Expressive color roles.
 *
 * All optical sheen rendering happens inside the Surface's clipped bounds and behind
 * the content so text, icons, and controls retain crisp Material 3 contrast with zero
 * corner bleed or washed-out overlays.
 */
@Composable
fun LiquidGlassSurface(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(24.dp),
    tint: Color = MaterialTheme.colorScheme.surfaceContainerHigh,
    contentColor: Color = contentColorFor(tint),
    glassAlpha: Float = 0.84f,
    shadowElevation: Dp = 0.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable () -> Unit
) {
    val isDark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    val primary = MaterialTheme.colorScheme.primary
    val tertiary = MaterialTheme.colorScheme.tertiary
    val outlineVariant = MaterialTheme.colorScheme.outlineVariant

    val interactionSource = remember { MutableInteractionSource() }
    val isPressed by interactionSource.collectIsPressedAsState()
    val pressScale by animateFloatAsState(
        targetValue = if (onClick != null && isPressed) 0.985f else 1f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMedium
        ),
        label = "liquid_glass_press_scale"
    )

    val rimBrush = remember(isDark, primary, tertiary, outlineVariant) {
        Brush.linearGradient(
            colors = if (isDark) {
                listOf(
                    Color.White.copy(alpha = 0.26f),
                    primary.copy(alpha = 0.16f),
                    outlineVariant.copy(alpha = 0.24f),
                    Color.White.copy(alpha = 0.12f)
                )
            } else {
                listOf(
                    Color.White.copy(alpha = 0.92f),
                    outlineVariant.copy(alpha = 0.42f),
                    primary.copy(alpha = 0.14f),
                    Color.White.copy(alpha = 0.72f)
                )
            }
        )
    }

    val specularBrush = remember(isDark, primary) {
        Brush.linearGradient(
            colors = if (isDark) {
                listOf(
                    Color.White.copy(alpha = 0.08f),
                    Color.Transparent,
                    primary.copy(alpha = 0.04f)
                )
            } else {
                listOf(
                    Color.White.copy(alpha = 0.34f),
                    Color.White.copy(alpha = 0.06f),
                    primary.copy(alpha = 0.03f)
                )
            }
        )
    }

    val agslShader = remember {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching { RuntimeShader(LIQUID_GLASS_SHEEN_AGSL) }.getOrNull()
        } else null
    }

    val scaleModifier = if (onClick != null) {
        modifier.graphicsLayer {
            scaleX = pressScale
            scaleY = pressScale
        }
    } else {
        modifier
    }

    val containerColor = tint.copy(alpha = glassAlpha.coerceIn(0f, 1f))
    val border = BorderStroke(width = 1.dp, brush = rimBrush)

    val glassContent: @Composable () -> Unit = {
        Box(
            modifier = Modifier.drawBehind {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && agslShader != null) {
                    runCatching {
                        agslShader.setFloatUniform("resolution", size.width, size.height)
                        agslShader.setColorUniform(
                            "tintColor",
                            android.graphics.Color.argb(
                                if (isDark) 28 else 26,
                                (primary.red * 255).toInt(),
                                (primary.green * 255).toInt(),
                                (primary.blue * 255).toInt()
                            )
                        )
                        agslShader.setColorUniform(
                            "rimColor",
                            android.graphics.Color.argb(
                                if (isDark) 34 else 78,
                                255,
                                255,
                                255
                            )
                        )
                        drawRect(brush = ShaderBrush(agslShader))
                    }.onFailure {
                        drawRect(brush = specularBrush)
                    }
                } else {
                    drawRect(brush = specularBrush)
                }
            }
        ) {
            content()
        }
    }

    if (onClick != null) {
        Surface(
            onClick = onClick,
            interactionSource = interactionSource,
            shape = shape,
            color = containerColor,
            contentColor = contentColor,
            border = border,
            shadowElevation = shadowElevation,
            modifier = scaleModifier,
            content = glassContent
        )
    } else {
        Surface(
            shape = shape,
            color = containerColor,
            contentColor = contentColor,
            border = border,
            shadowElevation = shadowElevation,
            modifier = scaleModifier,
            content = glassContent
        )
    }
}

/**
 * Translucent refracting glass pill badge ("Flow" verb).
 * Keeps visual dimensions compact while providing a full 48dp touch target when clickable.
 */
@Composable
fun LiquidGlassBadge(
    modifier: Modifier = Modifier,
    tint: Color = MaterialTheme.colorScheme.primaryContainer,
    contentColor: Color = contentColorFor(tint),
    onClick: (() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit
) {
    if (onClick != null) {
        Box(
            modifier = modifier
                .minimumInteractiveComponentSize()
                .clip(CircleShape)
                .clickable(onClick = onClick),
            contentAlignment = Alignment.Center
        ) {
            LiquidGlassSurface(
                shape = CircleShape,
                tint = tint,
                contentColor = contentColor,
                glassAlpha = 0.88f,
                shadowElevation = 0.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    content = content
                )
            }
        }
    } else {
        LiquidGlassSurface(
            modifier = modifier,
            shape = CircleShape,
            tint = tint,
            contentColor = contentColor,
            glassAlpha = 0.88f,
            shadowElevation = 0.dp
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                content = content
            )
        }
    }
}

/**
 * Ambient Material 3 Expressive color backdrop so translucent Liquid Glass surfaces have subtle
 * tonal depth across both light and dark modes without hurting contrast.
 */
@Composable
fun Modifier.liquidGlassBackdrop(): Modifier {
    val background = MaterialTheme.colorScheme.background
    val primary = MaterialTheme.colorScheme.primary
    val secondary = MaterialTheme.colorScheme.secondary
    val tertiary = MaterialTheme.colorScheme.tertiary
    val isDark = background.luminance() < 0.5f

    return this
        .background(background)
        .drawBehind {
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(
                        primary.copy(alpha = if (isDark) 0.14f else 0.10f),
                        Color.Transparent
                    ),
                    center = Offset(size.width * 0.88f, size.height * 0.08f),
                    radius = size.maxDimension * 0.56f
                )
            )
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(
                        tertiary.copy(alpha = if (isDark) 0.11f else 0.08f),
                        Color.Transparent
                    ),
                    center = Offset(size.width * 0.10f, size.height * 0.44f),
                    radius = size.maxDimension * 0.50f
                )
            )
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(
                        secondary.copy(alpha = if (isDark) 0.10f else 0.07f),
                        Color.Transparent
                    ),
                    center = Offset(size.width * 0.80f, size.height * 0.90f),
                    radius = size.maxDimension * 0.52f
                )
            )
        }
}

data class LiquidGlassNavItem(
    val route: String,
    val label: String,
    val testTag: String,
    val icon: @Composable (selected: Boolean) -> Unit
)

/**
 * Floating Liquid Glass bottom navigation dock with an animated spring-physics sliding glass
 * lens indicator ("Travel" verb).
 */
@Composable
fun LiquidGlassBottomBar(
    items: List<LiquidGlassNavItem>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val safeIndex = selectedIndex.coerceIn(0, (items.size - 1).coerceAtLeast(0))

    Box(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center
    ) {
        LiquidGlassSurface(
            shape = CircleShape,
            tint = MaterialTheme.colorScheme.surfaceContainerHigh,
            glassAlpha = 0.92f,
            shadowElevation = 0.dp,
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth()
                .height(64.dp)
        ) {
            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(5.dp)
            ) {
                val count = items.size.coerceAtLeast(1)
                val slotWidth = maxWidth / count
                val indicatorOffset by animateDpAsState(
                    targetValue = slotWidth * safeIndex,
                    animationSpec = spring(
                        dampingRatio = 0.74f,
                        stiffness = 400f
                    ),
                    label = "liquid_glass_tab_travel"
                )

                // Sliding glass lens pill
                LiquidGlassSurface(
                    shape = CircleShape,
                    tint = MaterialTheme.colorScheme.primaryContainer,
                    glassAlpha = 0.92f,
                    shadowElevation = 0.dp,
                    modifier = Modifier
                        .offset(x = indicatorOffset)
                        .width(slotWidth)
                        .fillMaxHeight()
                ) {}

                Row(modifier = Modifier.fillMaxSize()) {
                    items.forEachIndexed { index, item ->
                        val selected = index == safeIndex
                        val itemColor = if (selected) {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        }

                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clip(CircleShape)
                                .clickable(
                                    role = Role.Tab,
                                    onClick = { onSelect(index) }
                                )
                                .testTag(item.testTag),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)
                        ) {
                            CompositionLocalProvider(LocalContentColor provides itemColor) {
                                item.icon(selected)
                                Text(
                                    text = item.label,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = itemColor,
                                    maxLines = 1
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
