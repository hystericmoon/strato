package app.strato.data.util

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * PostgREST timestamptz parsing/formatting without java.time (minSdk 24, no desugaring).
 * Postgres emits microseconds ("2026-12-18T10:11:12.123456+00:00"); SimpleDateFormat would
 * misread six fraction digits as milliseconds, so this is parsed by hand.
 */
object IsoTime {
    private val pattern = Regex(
        """^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|z|[+-]\d{2}(?::?\d{2})?)?$"""
    )

    fun parse(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        val m = pattern.matchEntire(iso.trim()) ?: return null
        val g = m.groupValues
        val millis = g[7].padEnd(3, '0').take(3).toIntOrNull() ?: 0
        val offsetMillis = when (val off = g[8]) {
            "", "Z", "z" -> 0L
            else -> {
                val sign = if (off[0] == '-') -1 else 1
                val digits = off.drop(1).replace(":", "")
                val h = digits.take(2).toInt()
                val min = digits.drop(2).ifEmpty { "0" }.toInt()
                sign * (h * 60L + min) * 60_000L
            }
        }
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US)
        cal.clear()
        cal.set(
            g[1].toInt(), g[2].toInt() - 1, g[3].toInt(),
            g[4].toInt(), g[5].toInt(), g[6].toInt()
        )
        cal.set(Calendar.MILLISECOND, millis)
        return cal.timeInMillis - offsetMillis
    }

    fun format(epochMillis: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(java.util.Date(epochMillis))
}
