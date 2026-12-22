package app.strato.data.find

import java.text.Normalizer
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max

// Port of packages/shared/src/find.ts, colors.ts and filterItems in collections.ts. The same
// library and query must give the same ids in the same order as on the web (FindParityTest).

/** Colour families a reference can be found by, in the order the filter shows them. */
val COLOR_FAMILIES = listOf(
    "red", "orange", "yellow", "green", "teal", "blue", "violet", "pink", "black", "white"
)

/** A UI pattern or platform: [words] drive the guess and search. */
data class FindTerm(val id: String, val label: String, val words: List<String>)

private fun term(id: String, label: String, vararg words: String) = FindTerm(id, label, words.toList())

/** UI patterns a reference can show, in filter order. */
val PATTERNS = listOf(
    term("onboarding", "Onboarding", "onboarding", "welcome screen", "walkthrough", "getting started", "product tour"),
    term("sign-in", "Sign in", "sign in", "signin", "sign up", "signup", "login", "log in", "authentication", "password"),
    term("landing", "Landing page", "landing page", "landing", "homepage", "hero section"),
    term("dashboard", "Dashboard", "dashboard", "analytics", "admin panel", "kpi"),
    term("table", "Table", "table", "data grid", "datagrid", "spreadsheet"),
    term("form", "Form", "form", "input field", "survey", "questionnaire"),
    term("search", "Search and filter", "search results", "search bar", "autocomplete", "faceted", "filters"),
    term("navigation", "Navigation", "navigation", "navbar", "sidebar", "tab bar", "menu", "breadcrumb"),
    term("settings", "Settings", "settings", "preferences", "account page"),
    term("pricing", "Pricing", "pricing", "plans", "paywall", "subscription"),
    term("checkout", "Checkout", "checkout", "cart", "payment", "order summary"),
    term("empty-state", "Empty state", "empty state", "zero state", "no results", "404")
)

const val MAX_PATTERNS = 5

val PLATFORMS = listOf(
    term("mobile", "Mobile", "mobile", "phone", "ios", "iphone", "android", "app store"),
    term("web", "Web", "web app", "website", "desktop", "browser")
)

/** Stored when the user says it is neither. Null means nobody has said, so clients guess. */
const val NO_PLATFORM = "none"

data class FindCriteria(
    /** Any of these. */
    val patterns: List<String> = emptyList(),
    val platform: String? = null,
    /** Any of these. */
    val colors: List<String> = emptyList()
) {
    val activeCount: Int get() = patterns.size + (if (platform != null) 1 else 0) + colors.size
}

val NO_FIND_CRITERIA = FindCriteria()

/** What matching reads from a saved reference: the server's columns, not the local display values. */
data class FindItem(
    val id: String,
    val type: String = "link",
    val title: String = "",
    val note: String? = null,
    val tags: List<String> = emptyList(),
    val url: String? = null,
    val description: String? = null,
    val source: String? = null,
    val patterns: List<String>? = null,
    val platform: String? = null,
    val colors: List<String>? = null,
    val collectionId: String? = null,
    val createdAt: Long = 0L
)

// JavaScript's \s, which unlike Java's includes non-ASCII spaces.
private const val JS_SPACE =
    "\\t\\n\\x0B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"
private val MARKS = Regex("\\p{M}")
private val NOT_WORD = Regex("[^\\p{L}\\p{N}]+")
private val HASH_TAG = Regex("(^|[$JS_SPACE])#([^$JS_SPACE#,]+)")
private val WORD_ENDING = Regex("(ings?|ed|es|s)$")

/** Lower case, no accents, punctuation as single spaces, padded so ` word ` finds whole words. */
private fun normalize(text: String): String {
    val plain = Normalizer.normalize(text, Normalizer.Form.NFD).replace(MARKS, "").lowercase(Locale.ROOT)
    return " ${plain.replace(NOT_WORD, " ").trim(' ')} "
}

/** Whole words, or their plural. */
private fun mentions(text: String, words: List<String>) =
    words.any { text.contains(" $it ") || text.contains(" ${it}s ") }

data class Facet<T>(
    val value: T,
    /** True when nobody set it: show it as a suggestion, never as fact. */
    val guessed: Boolean
)

private fun ownWords(item: FindItem) =
    normalize(listOf(item.title, item.note.orEmpty(), item.tags.joinToString(" "), item.url.orEmpty()).joinToString(" "))

/** The patterns the user set, or a guess from the title, note, tags and URL. */
fun itemPatterns(item: FindItem): Facet<List<String>> {
    item.patterns?.let { set ->
        return Facet(PATTERNS.map { it.id }.filter { it in set }, guessed = false)
    }
    val text = ownWords(item)
    return Facet(PATTERNS.filter { mentions(text, it.words) }.map { it.id }.take(MAX_PATTERNS), guessed = true)
}

fun itemPlatform(item: FindItem): Facet<String?> {
    if (!item.platform.isNullOrEmpty()) {
        return Facet(PLATFORMS.firstOrNull { it.id == item.platform }?.id, guessed = false)
    }
    if (item.type == "note") return Facet(null, guessed = true)
    val text = ownWords(item)
    val found = PLATFORMS.filter { mentions(text, it.words) }
    if (found.size == 1) return Facet(found[0].id, guessed = true)
    // An image saved on the phone is almost always a phone screenshot.
    val phoneShot = found.isEmpty() && item.type == "image" && item.source == "android"
    return Facet(if (phoneShot) "mobile" else null, guessed = true)
}

fun itemColors(item: FindItem): List<String> = COLOR_FAMILIES.filter { item.colors?.contains(it) == true }

/** Words that carry no meaning in "that calm onboarding with a progress indicator". */
private val STOP_WORDS = (
    "a an and the that this those these with without of for from in on at to by or is it its was were be i me my " +
        "you your some something thing where which who what when like one ones page site app screen design saw had has have"
    ).split(' ').toSet()

private fun stem(word: String) = if (word.length > 4) word.replaceFirst(WORD_ENDING, "") else word

data class SearchQuery(
    val terms: List<String>,
    /** Words typed as #tag: the reference must have the tag. */
    val tags: List<String>
) {
    val isSearching: Boolean get() = terms.isNotEmpty() || tags.isNotEmpty()
}

fun parseSearch(raw: String): SearchQuery {
    val tags = mutableListOf<String>()
    val rest = HASH_TAG.replace(raw) { match ->
        tags += match.groupValues[2].lowercase(Locale.ROOT)
        match.groupValues[1]
    }
    val all = normalize(rest).split(' ').filter { it.isNotEmpty() }.distinct()
    val meaningful = all.filterNot { it in STOP_WORDS }
    // "this one" is all stop words; searching for them beats ignoring the query.
    return SearchQuery(meaningful.ifEmpty { all }, tags)
}

/**
 * One reference with everything derived from it computed at most once. Keep the instance for as
 * long as [item] is unchanged.
 */
class IndexedItem(val item: FindItem) {
    val patterns by lazy { itemPatterns(item) }
    val platform by lazy { itemPlatform(item) }
    val colors by lazy { itemColors(item) }
    private val lowerTags by lazy { item.tags.map { it.lowercase(Locale.ROOT) } }

    /** The item's text as search reads it, with how much a match there is worth. */
    private val searchFields by lazy {
        val labels = (
            PATTERNS.filter { it.id in patterns.value }.map { it.label } +
                PLATFORMS.filter { it.id == platform.value }.map { it.label } +
                colors
            ).joinToString(" ")
        listOf(
            normalize(item.note.orEmpty()) to 5,
            normalize(item.title) to 4,
            normalize(item.tags.joinToString(" ")) to 4,
            normalize(labels) to 3,
            normalize(item.url.orEmpty()) to 2,
            normalize(item.description.orEmpty()) to 2
        )
    }

    fun matches(find: FindCriteria): Boolean {
        if (find.patterns.isNotEmpty() && patterns.value.none { it in find.patterns }) return false
        if (find.platform != null && platform.value != find.platform) return false
        if (find.colors.isNotEmpty() && colors.none { it in find.colors }) return false
        return true
    }

    /**
     * How well the item fits the words, or 0 for no match. One or two words must all appear.
     * Of a longer description half is enough. More matching words always beat better places.
     */
    fun score(query: SearchQuery): Double {
        if (!query.tags.all { tag -> lowerTags.any { it.startsWith(tag) } }) return 0.0
        if (query.terms.isEmpty()) return 1.0

        var matched = 0
        var weight = 0.0
        for (term in query.terms) {
            var best = 0.0
            for ((text, value) in searchFields) {
                if (text.contains(" $term ")) best = max(best, value.toDouble())
                else if (text.contains(" ${stem(term)}")) best = max(best, value * 0.8)
                else if (term.length >= 3 && text.contains(term)) best = max(best, value * 0.4)
            }
            if (best > 0) matched += 1
            weight += best
        }
        val count = query.terms.size
        if (matched < (if (count <= 2) count else ceil(count / 2.0).toInt())) return 0.0
        return matched * 100 + weight / count
    }
}

/** A collection and everything nested in it. [parents] maps each collection id to its parent's. */
fun descendantIds(parents: Map<String, String?>, rootId: String): Set<String> {
    val result = mutableSetOf(rootId)
    var added = true
    while (added) {
        added = false
        for ((id, parent) in parents) {
            if (parent != null && parent in result && result.add(id)) added = true
        }
    }
    return result
}

/** Pattern / platform / colour and search. Newest first, or best match first when there is a query. */
fun findItems(items: List<IndexedItem>, find: FindCriteria, query: SearchQuery): List<IndexedItem> {
    val searching = query.isSearching
    return items
        .filter { it.matches(find) }
        .map { it to if (searching) it.score(query) else 1.0 }
        .filter { it.second > 0 }
        .sortedWith(
            compareByDescending<Pair<IndexedItem, Double>> { it.second }
                .thenByDescending { it.first.item.createdAt }
        )
        .map { it.first }
}

data class Facets(
    val patterns: List<String> = emptyList(),
    val platforms: List<String> = emptyList(),
    val colors: List<String> = emptyList()
)

/** The filter values that occur in these items, in vocabulary order. */
fun availableFacets(items: List<IndexedItem>): Facets {
    val patterns = HashSet<String>()
    val platforms = HashSet<String>()
    val colors = HashSet<String>()
    for (item in items) {
        patterns += item.patterns.value
        item.platform.value?.let { platforms += it }
        colors += item.colors
    }
    return Facets(
        PATTERNS.map { it.id }.filter { it in patterns },
        PLATFORMS.map { it.id }.filter { it in platforms },
        COLOR_FAMILIES.filter { it in colors }
    )
}
