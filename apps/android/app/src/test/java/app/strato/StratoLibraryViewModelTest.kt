package app.strato

import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import app.strato.data.find.FindCriteria
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.CollectionEntity
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.StoredSession
import app.strato.ui.LibraryResults
import app.strato.ui.LibrarySearch
import app.strato.ui.MainViewModel
import app.strato.ui.VaultFilterState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestStratoApp::class)
class StratoLibraryViewModelTest {

    private val app: TestStratoApp = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(Dispatchers.Main)
    private val session get() = app.container.settingsDataStore.sessionStore

    private val rows = listOf(
        row("a", "Calm onboarding", createdAt = 3, patterns = "onboarding", platform = "mobile", colors = "teal", collection = "child"),
        row("b", "Pricing page", createdAt = 2, colors = "violet", collection = "parent"),
        row("c", "A note about onboarding", createdAt = 1, type = CaptureType.NOTE)
    )

    private fun row(
        id: String,
        title: String,
        createdAt: Long,
        type: String = CaptureType.LINK,
        patterns: String? = null,
        platform: String? = null,
        colors: String? = null,
        collection: String? = null
    ) = CaptureItemEntity(
        localId = id, remoteId = id, type = type, title = title, createdAt = createdAt, syncStatus = SyncStatus.SYNCED,
        patternsCsv = patterns, platform = platform, colorsCsv = colors, collectionId = collection
    )

    @Before
    fun setUp() = runBlocking {
        val db = app.container.database
        db.captureItemDao().clearSyncedItems()
        db.captureItemDao().insertAll(rows)
        db.collectionDao().deleteAll()
        db.collectionDao().upsertAll(
            listOf(CollectionEntity("parent", name = "Parent"), CollectionEntity("child", parentId = "parent", name = "Child"))
        )
        session.save(StoredSession("access", "refresh", "u1", "a@b.c", 0L))
    }

    @After
    fun tearDown() {
        scope.cancel()
        session.clear()
    }

    private fun await(condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (!condition()) {
            shadowOf(Looper.getMainLooper()).idle()
            check(System.currentTimeMillis() < deadline) { "timed out" }
            Thread.sleep(5)
        }
    }

    private fun viewModel(handle: SavedStateHandle = SavedStateHandle()) = MainViewModel(app, handle).also { vm ->
        scope.launch { vm.library.collect {} }
        await { vm.library.value.loaded }
    }

    private fun MainViewModel.ids() = library.value.items.map { it.localId }

    @Test
    fun `find combines with collection and type, and counts the collection`() {
        val vm = viewModel()
        assertEquals(listOf("a", "b", "c"), vm.ids())

        vm.updateSearchQuery("onboarding")
        await { vm.library.value.filter.query == "onboarding" }
        assertEquals(listOf("a", "c"), vm.ids())

        vm.selectTypeFilter(CaptureType.NOTE)
        await { vm.ids() == listOf("c") }
        assertEquals(3, vm.library.value.scopeCount)

        vm.clearFilters()
        vm.selectCollectionFilter("parent")
        await { vm.library.value.filter == VaultFilterState(selectedCollectionId = "parent") }
        assertEquals("sub-collections are included", listOf("a", "b"), vm.ids())
        assertEquals(2, vm.library.value.scopeCount)
        assertEquals(listOf("teal", "violet"), vm.library.value.facets.colors)

        vm.setFindCriteria(FindCriteria(colors = listOf("violet")))
        await { vm.ids() == listOf("b") }
        vm.clearFilters()
        assertEquals(VaultFilterState(selectedCollectionId = "parent"), vm.filterState.value)
    }

    @Test
    fun `filters come back after the process is recreated`() {
        val handle = SavedStateHandle()
        val filter = VaultFilterState(
            query = "onboarding",
            selectedCollectionId = "parent",
            selectedType = CaptureType.LINK,
            find = FindCriteria(listOf("onboarding"), "mobile", listOf("teal"))
        )
        viewModel(handle).apply {
            updateSearchQuery(filter.query)
            selectCollectionFilter(filter.selectedCollectionId)
            selectTypeFilter(filter.selectedType)
            setFindCriteria(filter.find)
        }

        val restored = viewModel(SavedStateHandle(handle.keys().associateWith { handle.get<Any?>(it) }))
        assertEquals(filter, restored.filterState.value)
        await { restored.ids() == listOf("a") }
    }

    @Test
    fun `filters clear when the account signs out`() {
        val vm = viewModel()
        vm.updateSearchQuery("pricing")
        vm.setFindCriteria(FindCriteria(platform = "web"))
        shadowOf(Looper.getMainLooper()).idle()

        session.clear()

        await { vm.filterState.value == VaultFilterState() }
    }

    @Test
    fun `a changed row is derived again and an unchanged one is reused`() {
        val search = LibrarySearch()
        val filter = VaultFilterState(find = FindCriteria(patterns = listOf("pricing")))
        fun run(items: List<CaptureItemEntity>): LibraryResults = search.run(items, emptyList(), filter)

        assertEquals(listOf("b"), run(rows).items.map { it.localId })
        assertEquals(emptyList<String>(), run(rows.map { it.copy(patternsCsv = "") }).items.map { it.localId })
        assertEquals(listOf("b"), run(rows).items.map { it.localId })
        assertTrue(run(emptyList()).items.isEmpty())
    }
}
