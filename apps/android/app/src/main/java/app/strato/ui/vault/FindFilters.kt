package app.strato.ui.vault

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.strato.R
import app.strato.data.find.COLOR_FAMILIES
import app.strato.data.find.Facets
import app.strato.data.find.FindCriteria
import app.strato.data.find.NO_FIND_CRITERIA
import app.strato.data.find.PATTERNS
import app.strato.data.find.PLATFORMS
import app.strato.data.find.parseSearch
import app.strato.ui.LibraryResults
import app.strato.ui.VaultFilterState
import app.strato.ui.components.stratoControlBorder
import app.strato.ui.components.stratoFilterChipBorder
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal data class Swatch(val name: String, val color: Color, val check: Color)

private val LIGHT_CHECK = Color(0xFFFFFFFF)
private val DARK_CHECK = Color(0xFF18181B)

/** The colour each family is shown as, the same as on the web. Data, not theme: the same in light and dark. */
internal val SWATCHES: Map<String, Swatch> = mapOf(
    "red" to Swatch("Red", Color(0xFFDC2626), LIGHT_CHECK),
    "orange" to Swatch("Orange", Color(0xFFC2410C), LIGHT_CHECK),
    "yellow" to Swatch("Yellow", Color(0xFFD9A21B), DARK_CHECK),
    "green" to Swatch("Green", Color(0xFF15803D), LIGHT_CHECK),
    "teal" to Swatch("Teal", Color(0xFF0F766E), LIGHT_CHECK),
    "blue" to Swatch("Blue", Color(0xFF1D4ED8), LIGHT_CHECK),
    "violet" to Swatch("Violet", Color(0xFF6D28D9), LIGHT_CHECK),
    "pink" to Swatch("Pink", Color(0xFFBE185D), LIGHT_CHECK),
    "black" to Swatch("Black", Color(0xFF18181B), LIGHT_CHECK),
    "white" to Swatch("White", Color(0xFFF4F4F5), DARK_CHECK)
)

private fun List<String>.toggle(value: String, order: List<String>): List<String> =
    if (value in this) this - value else order.filter { it == value || it in this }

private fun references(n: Int) = "$n ${if (n == 1) "reference" else "references"}"

/** What to try when nothing matches, in the web app's words. */
internal fun noMatchAdvice(filter: VaultFilterState): String {
    val narrowedBy = listOfNotNull(
        "colour".takeIf { filter.find.colors.isNotEmpty() },
        "platform".takeIf { filter.find.platform != null },
        "pattern".takeIf { filter.find.patterns.isNotEmpty() },
        "type".takeIf { filter.selectedType != null }
    )
    val names = when (narrowedBy.size) {
        0, 1 -> narrowedBy.firstOrNull().orEmpty()
        2 -> "${narrowedBy[0]} or ${narrowedBy[1]}"
        else -> narrowedBy.dropLast(1).joinToString(", ") + ", or " + narrowedBy.last()
    }
    val relax = listOfNotNull(
        "removing the $names filter".takeIf { narrowedBy.isNotEmpty() },
        "describing it in other words".takeIf { filter.query.isNotBlank() }
    )
    return if (relax.isEmpty()) "Try clearing your filters." else "Try ${relax.joinToString(", or ")}."
}

/** The Filters button and "Reset filters", over one removable chip for each filter in use. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FindBar(
    find: FindCriteria,
    canFilter: Boolean,
    canReset: Boolean,
    onOpen: () -> Unit,
    onChange: (FindCriteria) -> Unit,
    onReset: () -> Unit,
    buttonModifier: Modifier = Modifier
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            itemVerticalAlignment = Alignment.CenterVertically
        ) {
            if (canFilter) FiltersButton(find.activeCount, onOpen, buttonModifier)
            if (canReset) {
                TextButton(onClick = onReset, shape = MaterialTheme.shapes.medium) {
                    Text("Reset filters")
                }
            }
        }
        if (find.activeCount > 0) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PATTERNS.filter { it.id in find.patterns }.forEach {
                    RemovableChip(it.label) { onChange(find.copy(patterns = find.patterns - it.id)) }
                }
                PLATFORMS.filter { it.id == find.platform }.forEach {
                    RemovableChip(it.label) { onChange(find.copy(platform = null)) }
                }
                COLOR_FAMILIES.filter { it in find.colors }.forEach {
                    val swatch = SWATCHES.getValue(it)
                    RemovableChip(swatch.name, swatch.color) { onChange(find.copy(colors = find.colors - it)) }
                }
            }
        }
    }
}

@Composable
private fun FiltersButton(activeCount: Int, onClick: () -> Unit, modifier: Modifier) {
    OutlinedButton(
        onClick = onClick,
        shape = MaterialTheme.shapes.medium,
        border = stratoControlBorder(),
        modifier = modifier
            .heightIn(min = 48.dp)
            .testTag("vault_filters_button")
    ) {
        Icon(
            painter = painterResource(R.drawable.lucide_sliders_horizontal),
            contentDescription = null,
            modifier = Modifier.size(18.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(if (activeCount > 0) "Filters, $activeCount active" else "Filters")
    }
}

@Composable
private fun RemovableChip(label: String, color: Color? = null, onRemove: () -> Unit) {
    InputChip(
        selected = false,
        onClick = onRemove,
        label = { Text(label, modifier = Modifier.clearAndSetSemantics {}) },
        leadingIcon = color?.let {
            { ColorDot(it) }
        },
        trailingIcon = {
            Icon(
                painter = painterResource(R.drawable.lucide_x),
                contentDescription = null,
                modifier = Modifier.size(16.dp)
            )
        },
        border = InputChipDefaults.inputChipBorder(
            enabled = true,
            selected = false,
            borderColor = MaterialTheme.colorScheme.outline
        ),
        modifier = Modifier.semantics { contentDescription = "Remove $label filter" }
    )
}

@Composable
private fun ColorDot(color: Color) {
    Box(
        modifier = Modifier
            .size(16.dp)
            .background(color, RoundedCornerShape(4.dp))
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(4.dp))
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ResultCount(library: LibraryResults) {
    val filter = library.filter
    val counting = filter.query.isNotBlank() || filter.find.activeCount > 0
    val count = library.items.size
    val text = if (counting) {
        "$count ${if (count == 1) "match" else "matches"} in ${references(library.scopeCount)}"
    } else {
        references(count)
    }
    // Screen readers announce changes to this text, so wait for a pause in typing.
    var shown by remember { mutableStateOf(text) }
    var settledQuery by remember { mutableStateOf(filter.query) }
    LaunchedEffect(text, filter.query) {
        if (filter.query != settledQuery) delay(500)
        settledQuery = filter.query
        shown = text
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text = shown,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier
                .testTag("vault_result_count")
                .semantics { liveRegion = LiveRegionMode.Polite }
        )
        if (count > 1 && parseSearch(filter.query).terms.isNotEmpty()) {
            Text(
                text = "Best match first",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun FilterSheet(
    find: FindCriteria,
    available: Facets,
    resultCount: Int,
    onChange: (FindCriteria) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.testTag("filter_sheet")) {
            Column(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(
                    text = "Filters",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.semantics { heading() }
                )

                // A selected value is always offered, so it can be turned off.
                val patterns = PATTERNS.filter { it.id in available.patterns || it.id in find.patterns }
                if (patterns.isNotEmpty()) {
                    FilterGroup("Pattern") {
                        patterns.forEach { pattern ->
                            ToggleChip(pattern.label, pattern.id in find.patterns) {
                                onChange(
                                    find.copy(patterns = find.patterns.toggle(pattern.id, PATTERNS.map { it.id }))
                                )
                            }
                        }
                    }
                }
                val platforms = PLATFORMS.filter { it.id in available.platforms || it.id == find.platform }
                if (platforms.isNotEmpty()) {
                    FilterGroup("Platform") {
                        platforms.forEach { platform ->
                            val selected = find.platform == platform.id
                            ToggleChip(platform.label, selected) {
                                onChange(find.copy(platform = platform.id.takeUnless { selected }))
                            }
                        }
                    }
                }
                val colors = COLOR_FAMILIES.filter { it in available.colors || it in find.colors }
                if (colors.isNotEmpty()) {
                    FilterGroup("Colour") {
                        colors.forEach { color ->
                            ColorToggle(SWATCHES.getValue(color), color in find.colors) {
                                onChange(find.copy(colors = find.colors.toggle(color, COLOR_FAMILIES)))
                            }
                        }
                    }
                }
            }

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.End),
                itemVerticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp)
            ) {
                TextButton(
                    onClick = { onChange(NO_FIND_CRITERIA) },
                    enabled = find.activeCount > 0,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.testTag("filter_sheet_reset")
                ) {
                    Text("Reset")
                }
                Button(
                    onClick = { scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() } },
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .testTag("filter_sheet_show")
                ) {
                    Text("Show ${references(resultCount)}")
                }
            }
        }
    }
}

/** A labelled set of toggles. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterGroup(label: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.semantics { heading() }
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { content() }
    }
}

@Composable
private fun ToggleChip(label: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(label) },
        border = stratoFilterChipBorder(selected),
        leadingIcon = if (selected) {
            {
                Icon(
                    painter = painterResource(R.drawable.lucide_check),
                    contentDescription = null,
                    modifier = Modifier.size(16.dp)
                )
            }
        } else null
    )
}

@Composable
private fun ColorToggle(swatch: Swatch, selected: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .selectable(selected = selected, role = Role.Checkbox, onClick = onClick)
            .widthIn(min = 56.dp)
            .heightIn(min = 48.dp)
            .padding(vertical = 4.dp, horizontal = 2.dp)
    ) {
        // The ring and the check mark show the selection without relying on colour.
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(44.dp)
                .then(
                    if (selected) {
                        Modifier.border(2.dp, MaterialTheme.colorScheme.onSurface, RoundedCornerShape(12.dp))
                    } else {
                        Modifier
                    }
                )
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .background(swatch.color, shape)
                    .border(1.dp, MaterialTheme.colorScheme.outline, shape)
            ) {
                if (selected) {
                    Icon(
                        painter = painterResource(R.drawable.lucide_check),
                        contentDescription = null,
                        tint = swatch.check,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
        Text(text = swatch.name, style = MaterialTheme.typography.labelMedium)
    }
}
