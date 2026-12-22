package app.strato.ui

import app.strato.data.find.Facets
import app.strato.data.find.FindItem
import app.strato.data.find.IndexedItem
import app.strato.data.find.availableFacets
import app.strato.data.find.descendantIds
import app.strato.data.find.findItems
import app.strato.data.find.parseSearch
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CollectionEntity
import app.strato.data.local.SyncStatus
import java.util.concurrent.ConcurrentHashMap

data class LibraryResults(
    val items: List<CaptureItemEntity> = emptyList(),
    /** References in the chosen collection (or the library), before type, filters and search. */
    val scopeCount: Int = 0,
    /** Filter values that occur in that same scope. */
    val facets: Facets = Facets(),
    /** What these results are for, which can trail what is being typed. */
    val filter: VaultFilterState = VaultFilterState(),
    /** False until the saved references have been read. */
    val loaded: Boolean = false
)

/** The server's view of a row, so matching sees what the web app sees. */
fun CaptureItemEntity.toFindItem() = FindItem(
    id = localId,
    type = type,
    // A synced row without a server title shows a stand-in, which is not something to search.
    title = if (syncStatus == SyncStatus.SYNCED && titleIsAuto) "" else title.orEmpty(),
    note = note,
    tags = tagsCsv.split(',').filter { it.isNotEmpty() },
    url = url,
    description = description,
    source = source,
    patterns = patternsCsv?.split(',')?.filter { it.isNotEmpty() },
    platform = platform,
    colors = colorsCsv?.split(',')?.filter { it.isNotEmpty() },
    collectionId = collectionId,
    createdAt = createdAt
)

/** The Library's filtering, remembering what it derived from each unchanged reference. */
class LibrarySearch {
    private class Entry(val row: CaptureItemEntity, val indexed: IndexedItem)

    private val cache = ConcurrentHashMap<String, Entry>()

    fun run(
        items: List<CaptureItemEntity>,
        collections: List<CollectionEntity>,
        filter: VaultFilterState
    ): LibraryResults {
        val rows = HashMap<String, CaptureItemEntity>(items.size * 2)
        val allowed = filter.selectedCollectionId?.let { root ->
            descendantIds(collections.associate { it.id to it.parentId }, root)
        }
        val scope = ArrayList<IndexedItem>(items.size)
        for (row in items) {
            if (allowed != null && row.collectionId !in allowed) continue
            rows[row.localId] = row
            val hit = cache[row.localId]?.takeIf { it.row == row }
                ?: Entry(row, IndexedItem(row.toFindItem())).also { cache[row.localId] = it }
            scope += hit.indexed
        }
        if (cache.size > items.size) cache.keys.retainAll(items.mapTo(HashSet()) { it.localId })

        val typed = if (filter.selectedType == null) scope else scope.filter { it.item.type == filter.selectedType }
        return LibraryResults(
            items = findItems(typed, filter.find, parseSearch(filter.query)).map { rows.getValue(it.item.id) },
            scopeCount = scope.size,
            facets = availableFacets(scope),
            filter = filter,
            loaded = true
        )
    }
}
