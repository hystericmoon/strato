package app.strato.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp

data class StratoNavItem(
    val route: String,
    val label: String,
    @DrawableRes val icon: Int,
    val badgeCount: Int = 0
)

@Composable
fun StratoNavIcon(item: StratoNavItem) {
    // The label next to the icon names the destination, so the icon itself is decorative.
    val icon: @Composable () -> Unit = { Icon(painterResource(item.icon), contentDescription = null) }
    if (item.badgeCount > 0) {
        BadgedBox(badge = { Badge { Text(item.badgeCount.coerceAtMost(99).toString()) } }) { icon() }
    } else {
        icon()
    }
}

/** Standard full-width bottom bar with a hairline on top. */
@Composable
fun StratoBottomBar(
    items: List<StratoNavItem>,
    selectedRoute: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = MaterialTheme.colorScheme
    Column(modifier = modifier) {
        HorizontalDivider(color = colors.outlineVariant)
        NavigationBar(containerColor = colors.surface, tonalElevation = 0.dp) {
            items.forEach { item ->
                NavigationBarItem(
                    selected = item.route == selectedRoute,
                    onClick = { onSelect(item.route) },
                    icon = { StratoNavIcon(item) },
                    label = { Text(item.label) },
                    colors = NavigationBarItemDefaults.colors(
                        indicatorColor = colors.primaryContainer,
                        selectedIconColor = colors.onPrimaryContainer,
                        selectedTextColor = colors.onPrimaryContainer,
                        unselectedIconColor = colors.onSurfaceVariant,
                        unselectedTextColor = colors.onSurfaceVariant
                    ),
                    modifier = Modifier.testTag("nav_item_${item.route}")
                )
            }
        }
    }
}
