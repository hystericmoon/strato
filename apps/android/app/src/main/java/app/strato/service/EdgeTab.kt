package app.strato.service

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.absolutePadding
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.AbsoluteRoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.strato.R

/** Sizes shared by the composables and the service that places their window. */
object EdgeTabSize {
    val touchWidth = 28.dp
    val height = 72.dp
    val tabHeight = 48.dp
    val restWidth = 8.dp
    val screenshotWidth = 12.dp
    val maxStretch = 60.dp
    val openThreshold = 28.dp
    val moveStep = 72.dp
}

// The tab and the tile sit over other apps, so they do not follow the theme.
private val TabFill = Color(0x7318181B)
private val TabLightOutline = Color(0xE6FFFFFF)
private val TabDarkOutline = Color(0x9918181B)
private val BrandBlue = Color(0xFF1D4ED8)

private const val ANIMATION_MILLIS = 180

/** The resting tab. Drags are handled by [EdgeTabTouchLayout]; this covers taps and screen readers. */
@Composable
fun EdgeTab(
    pendingSyncCount: Int,
    hasReadyScreenshot: Boolean,
    onLeftEdge: Boolean,
    onOpen: () -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onMoveToOtherEdge: () -> Unit,
    modifier: Modifier = Modifier,
    /** Width while the finger is sliding the tab, or null at rest. */
    stretchWidth: Dp? = null
) {
    val description = stringResource(R.string.edge_tab_description)
    val state = listOfNotNull(
        pendingDescription(pendingSyncCount),
        if (hasReadyScreenshot) stringResource(R.string.edge_tab_state_screenshot) else null
    ).joinToString(", ")
    val moveUp = stringResource(R.string.edge_tab_move_up)
    val moveDown = stringResource(R.string.edge_tab_move_down)
    val moveAcross = stringResource(
        if (onLeftEdge) R.string.edge_tab_move_right else R.string.edge_tab_move_left
    )
    // Compose applies the system animation scale itself, so "animations off" ends these at once.
    val width by animateDpAsState(
        targetValue = stretchWidth
            ?: if (hasReadyScreenshot) EdgeTabSize.screenshotWidth else EdgeTabSize.restWidth,
        animationSpec = if (stretchWidth != null) snap() else tween(ANIMATION_MILLIS),
        label = "edgeTabWidth"
    )
    // The window only widens for a slide: whatever it covers is blocked for the app underneath.
    val sliding = stretchWidth != null || width >= EdgeTabSize.touchWidth
    val edge = if (onLeftEdge) AbsoluteAlignment.CenterLeft else AbsoluteAlignment.CenterRight

    Box(
        contentAlignment = edge,
        modifier = modifier
            .size(
                width = if (sliding) EdgeTabSize.maxStretch + 2.dp else EdgeTabSize.touchWidth,
                height = EdgeTabSize.height
            )
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
                onClick = onOpen
            )
            .semantics {
                contentDescription = description
                if (state.isNotEmpty()) stateDescription = state
                customActions = listOf(
                    CustomAccessibilityAction(moveUp) { onMoveUp(); true },
                    CustomAccessibilityAction(moveDown) { onMoveDown(); true },
                    CustomAccessibilityAction(moveAcross) { onMoveToOtherEdge(); true }
                )
            }
    ) {
        Canvas(Modifier.size(width, EdgeTabSize.tabHeight)) {
            val line = 1.dp.toPx()
            val radius = 8.dp.toPx()
            // Drawn for the right edge, mirrored for the left.
            scale(scaleX = if (onLeftEdge) -1f else 1f, scaleY = 1f) {
                // Clipping at the edge leaves the outlines open on that side.
                clipRect(left = -line, top = -line, right = size.width, bottom = size.height + line) {
                    fun outline(inset: Float, color: Color) = drawRoundRect(
                        color = color,
                        topLeft = Offset(inset, inset),
                        size = Size(size.width + radius * 2, size.height - inset * 2),
                        cornerRadius = CornerRadius(radius - inset),
                        style = Stroke(line)
                    )
                    drawRoundRect(
                        color = if (hasReadyScreenshot) BrandBlue else TabFill,
                        size = Size(size.width + radius * 2, size.height),
                        cornerRadius = CornerRadius(radius)
                    )
                    outline(line / 2, TabLightOutline)
                    outline(-line / 2, TabDarkOutline)
                }
            }
            if (pendingSyncCount > 0) {
                drawCircle(Color.White, radius = 2.5.dp.toPx(), center = center)
                drawCircle(TabDarkOutline, radius = 3.dp.toPx(), center = center, style = Stroke(line))
            }
        }
    }
}

/** What the tab opens into: one large button, plus a dismiss button while a screenshot is ready. */
@Composable
fun EdgeSaveButton(
    pendingSyncCount: Int,
    hasReadyScreenshot: Boolean,
    onLeftEdge: Boolean,
    onSave: () -> Unit,
    onDismissScreenshot: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = MaterialTheme.colorScheme
    // Over other apps the button needs a strong edge and a shadow to stand out from any content.
    val border = BorderStroke(1.dp, colors.outline)
    val fade = remember { Animatable(0f) }
    LaunchedEffect(Unit) { fade.animateTo(1f, tween(ANIMATION_MILLIS)) }

    val dismiss: @Composable () -> Unit = {
        if (hasReadyScreenshot) {
            Surface(
                onClick = onDismissScreenshot,
                shape = CircleShape,
                color = colors.surface,
                contentColor = colors.onSurface,
                border = border,
                shadowElevation = 4.dp,
                modifier = Modifier.size(48.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        painter = painterResource(R.drawable.lucide_x),
                        contentDescription = stringResource(R.string.edge_tab_dismiss_screenshot),
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
        }
    }

    val description = stringResource(
        if (hasReadyScreenshot) R.string.edge_tab_save_screenshot_description
        else R.string.edge_tab_save_description
    )
    val state = pendingDescription(pendingSyncCount)

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Absolute.spacedBy(8.dp),
        // Room for the shadow inside the wrap-content overlay window.
        modifier = modifier
            .absolutePadding(
                left = if (onLeftEdge) 0.dp else 8.dp,
                right = if (onLeftEdge) 8.dp else 0.dp,
                top = 8.dp,
                bottom = 8.dp
            )
            .alpha(fade.value)
    ) {
        if (!onLeftEdge) dismiss()
        Surface(
            onClick = onSave,
            // Rounded on the free side only: it sits against the screen edge.
            shape = if (onLeftEdge) {
                AbsoluteRoundedCornerShape(topRight = 28.dp, bottomRight = 28.dp)
            } else {
                AbsoluteRoundedCornerShape(topLeft = 28.dp, bottomLeft = 28.dp)
            },
            color = colors.surface,
            contentColor = colors.onSurface,
            border = border,
            shadowElevation = 4.dp,
            modifier = Modifier
                // Leaves the dismiss button its size when a large font makes the label wrap.
                .weight(1f, fill = false)
                .semantics {
                    contentDescription = description
                    if (state != null) stateDescription = state
                }
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .heightIn(min = 56.dp)
                    .absolutePadding(
                        left = if (onLeftEdge) 18.dp else 12.dp,
                        right = if (onLeftEdge) 12.dp else 18.dp,
                        top = 8.dp,
                        bottom = 8.dp
                    )
            ) {
                StratoTile()
                Text(
                    text = stringResource(
                        if (hasReadyScreenshot) R.string.edge_tab_save_screenshot else R.string.edge_tab_save
                    ),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.weight(1f, fill = false)
                )
                if (pendingSyncCount > 0) {
                    // As wide as its line is tall, so it stays round at large font sizes.
                    val badgeSize = with(LocalDensity.current) {
                        MaterialTheme.typography.labelSmall.lineHeight.toDp()
                    }.coerceAtLeast(18.dp)
                    Surface(
                        shape = CircleShape,
                        color = colors.tertiary,
                        contentColor = colors.onTertiary,
                        modifier = Modifier.defaultMinSize(minWidth = badgeSize, minHeight = badgeSize)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = pendingSyncCount.coerceAtMost(9).toString(),
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 4.dp)
                            )
                        }
                    }
                }
            }
        }
        if (onLeftEdge) dismiss()
    }
}

/** The brand tile (packages/shared/brand/strato-tile.svg): the mark at 54% of a blue square. */
@Composable
private fun StratoTile() {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(32.dp)
            .background(BrandBlue, RoundedCornerShape(percent = 23))
    ) {
        Icon(
            painter = painterResource(R.drawable.ic_stat_strato),
            contentDescription = null,
            tint = Color.White,
            modifier = Modifier.size(17.dp)
        )
    }
}

@Composable
private fun pendingDescription(count: Int): String? =
    if (count > 0) stringResource(R.string.edge_tab_state_pending, count) else null
