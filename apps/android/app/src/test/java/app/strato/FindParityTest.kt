package app.strato

import app.strato.data.find.FindCriteria
import app.strato.data.find.FindItem
import app.strato.data.find.IndexedItem
import app.strato.data.find.descendantIds
import app.strato.data.find.findItems
import app.strato.data.find.parseSearch
import app.strato.data.util.IsoTime
import com.squareup.moshi.Moshi
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * find-parity.json is what packages/shared/src (find.ts and filterItems) answers for a set of
 * references, queries and filters. The Kotlin port has to answer the same, in the same order.
 * Regenerate it from the TypeScript when the shared matching changes.
 */
@Suppress("UNCHECKED_CAST")
class FindParityTest {

    private val fixture = Moshi.Builder().build().adapter(Any::class.java)
        .fromJson(javaClass.getResource("/find-parity.json")!!.readText()) as Map<String, Any?>

    private fun rows(key: String) = fixture[key] as List<Map<String, Any?>>

    private fun Map<String, Any?>.text(key: String) = this[key] as String?
    private fun Map<String, Any?>.list(key: String) = this[key] as List<String>?

    private val items = rows("items").map {
        IndexedItem(
            FindItem(
                id = it.text("id")!!,
                type = it.text("type")!!,
                title = it.text("title")!!,
                note = it.text("note"),
                tags = it.list("tags")!!,
                url = it.text("url"),
                description = it.text("description"),
                source = it.text("source"),
                patterns = it.list("patterns"),
                platform = it.text("platform"),
                colors = it.list("colors"),
                collectionId = it.text("collection_id"),
                createdAt = IsoTime.parse(it.text("created_at"))!!
            )
        )
    }

    @Test
    fun `patterns platform and colours of every reference match the shared code`() {
        assertTrue(items.size >= 60)
        items.zip(rows("derived")).forEach { (item, expected) ->
            val id = item.item.id
            assertEquals(id, expected.list("patterns"), item.patterns.value)
            assertEquals(id, expected["patternsGuessed"], item.patterns.guessed)
            assertEquals(id, expected.text("platform"), item.platform.value)
            assertEquals(id, expected["platformGuessed"], item.platform.guessed)
            assertEquals(id, expected.list("colors"), item.colors)
        }
    }

    @Test
    fun `queries are read like the shared code`() {
        assertTrue(rows("queries").size >= 40)
        rows("queries").forEach {
            val parsed = parseSearch(it.text("raw")!!)
            assertEquals(it.text("raw"), it.list("terms"), parsed.terms)
            assertEquals(it.text("raw"), it.list("tags"), parsed.tags)
        }
    }

    @Test
    fun `searches and filters return the same ids in the same order`() {
        val parents = rows("collections").associate { it.text("id")!! to it.text("parent_id") }
        // In the fixture's order, like the web app's list: ties must keep it.
        rows("cases").forEach { case ->
            val allowed = case.text("collectionId")?.let { descendantIds(parents, it) }
            val result = findItems(
                items.filter { allowed == null || it.item.collectionId in allowed },
                FindCriteria(case.list("patterns")!!, case.text("platform"), case.list("colors")!!),
                parseSearch(case.text("query")!!)
            )
            assertEquals(
                "${case.text("query")} ${case["patterns"]} ${case["platform"]} ${case["colors"]} ${case["collectionId"]}",
                case.list("expected"),
                result.map { it.item.id }
            )
        }
    }
}
