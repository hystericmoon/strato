package app.strato

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import app.strato.data.local.StratoDatabase
import app.strato.data.local.SyncStatus
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Builds a genuine version-1 database (the schema Room generated for the original app name), then opens it
 * with the current Room database so Room itself validates the migrated schema.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestStratoApp::class)
class StratoMigrationTest {

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "migration-test.db"

    private fun createV1() {
        context.deleteDatabase(dbName)
        val helper = FrameworkSQLiteOpenHelperFactory().create(
            SupportSQLiteOpenHelper.Configuration.builder(context)
                .name(dbName)
                .callback(object : SupportSQLiteOpenHelper.Callback(1) {
                    override fun onCreate(db: SupportSQLiteDatabase) {
                        db.execSQL("CREATE TABLE IF NOT EXISTS `collections` (`id` TEXT NOT NULL, `name` TEXT NOT NULL, `color` TEXT, `icon` TEXT, `updatedAt` INTEGER NOT NULL, PRIMARY KEY(`id`))")
                        db.execSQL("CREATE TABLE IF NOT EXISTS `capture_items` (`localId` TEXT NOT NULL, `remoteId` TEXT, `userId` TEXT, `type` TEXT NOT NULL, `title` TEXT, `url` TEXT, `content` TEXT, `localImagePath` TEXT, `remoteImageUrl` TEXT, `storagePath` TEXT, `collectionId` TEXT, `tagsCsv` TEXT NOT NULL, `syncStatus` TEXT NOT NULL, `lastError` TEXT, `createdAt` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, PRIMARY KEY(`localId`))")
                        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_capture_items_remoteId` ON `capture_items` (`remoteId`)")
                        db.execSQL("CREATE INDEX IF NOT EXISTS `index_capture_items_syncStatus` ON `capture_items` (`syncStatus`)")
                        db.execSQL("CREATE INDEX IF NOT EXISTS `index_capture_items_collectionId` ON `capture_items` (`collectionId`)")
                        db.execSQL("CREATE INDEX IF NOT EXISTS `index_capture_items_createdAt` ON `capture_items` (`createdAt`)")
                    }

                    override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
                })
                .build()
        )
        val db = helper.writableDatabase
        db.execSQL("INSERT INTO collections VALUES ('c1', 'Research', '#fff', NULL, 100)")
        // Pending note, never synced.
        db.execSQL("INSERT INTO capture_items VALUES ('n1', NULL, NULL, 'note', 'Idea', NULL, 'body text', NULL, NULL, NULL, NULL, 'a,b', 'PENDING', NULL, 10, 11)")
        // Pending link: title was auto-derived, scrape may replace it.
        db.execSQL("INSERT INTO capture_items VALUES ('l1', NULL, NULL, 'link', 'example.com', 'https://example.com', NULL, NULL, NULL, NULL, 'c1', '', 'PENDING', NULL, 12, 12)")
        // Image already uploaded (public URL + storagePath) but the row insert failed.
        db.execSQL("INSERT INTO capture_items VALUES ('i1', NULL, 'u1', 'image', 'Shot', NULL, NULL, '/files/pending_uploads/1_a.jpg', 'https://p.supabase.co/storage/v1/object/public/media/u1/1-a.jpg', 'u1/1-a.jpg', NULL, '', 'FAILED', 'HTTP 400', 13, 13)")
        // Already synced item pulled from the server.
        db.execSQL("INSERT INTO capture_items VALUES ('s1', 'r1', 'u1', 'link', 'T', 'https://x.dev', 'desc', NULL, 'https://x.dev/og.png', NULL, NULL, 'z', 'SYNCED', NULL, 14, 15)")
        helper.close()
    }

    @Test
    fun `v1 to latest keeps unsynced captures and renames columns`() = runTest {
        createV1()
        val db = Room.databaseBuilder(context, StratoDatabase::class.java, dbName)
            .addMigrations(StratoDatabase.MIGRATION_1_2, StratoDatabase.MIGRATION_2_3, StratoDatabase.MIGRATION_3_4)
            .allowMainThreadQueries()
            .build()
        try {
            val items = db.captureItemDao()

            val collection = db.collectionDao().getAll().single()
            assertEquals("Research", collection.name)
            assertNull(collection.parentId)
            assertEquals(0L, collection.rev)

            val note = items.getByLocalId("n1")!!
            assertEquals("body text", note.description)
            assertNull(note.note)
            assertEquals("a,b", note.tagsCsv)
            assertEquals(SyncStatus.PENDING, note.syncStatus)
            assertEquals("android", note.source)
            assertEquals(false, note.titleIsAuto)

            val link = items.getByLocalId("l1")!!
            assertEquals(true, link.titleIsAuto)
            assertEquals("c1", link.collectionId)

            val image = items.getByLocalId("i1")!!
            assertEquals("u1/1-a.jpg", image.mediaPath)
            assertNull("public URL must not survive for uploaded media", image.imageUrl)
            assertEquals("/files/pending_uploads/1_a.jpg", image.localImagePath)
            assertEquals("failed rows get another chance", SyncStatus.PENDING, image.syncStatus)
            assertNull(image.lastError)

            val synced = items.getByRemoteId("r1")!!
            assertEquals("desc", synced.description)
            assertEquals("https://x.dev/og.png", synced.imageUrl)
            assertNull(synced.mediaPath)
            assertEquals(SyncStatus.SYNCED, synced.syncStatus)

            assertEquals(listOf("n1", "l1", "i1").toSet(), items.getPendingItems().map { it.localId }.toSet())
            assertTrue(items.getPendingItems().size == 3)
        } finally {
            db.close()
        }
    }

    @Test
    fun `v2 to v3 adds a null note and keeps unsynced captures`() = runTest {
        createV1()
        // Produce a real v2 file by running the shipped 1 -> 2 migration without Room.
        FrameworkSQLiteOpenHelperFactory().create(
            SupportSQLiteOpenHelper.Configuration.builder(context)
                .name(dbName)
                .callback(object : SupportSQLiteOpenHelper.Callback(2) {
                    override fun onCreate(db: SupportSQLiteDatabase) = error("v1 file must exist")

                    override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) =
                        StratoDatabase.MIGRATION_1_2.migrate(db)
                })
                .build()
        ).use { assertEquals(2, it.writableDatabase.version) }

        val db = Room.databaseBuilder(context, StratoDatabase::class.java, dbName)
            .addMigrations(StratoDatabase.MIGRATION_2_3, StratoDatabase.MIGRATION_3_4)
            .allowMainThreadQueries()
            .build()
        try {
            val items = db.captureItemDao()
            assertEquals(setOf("n1", "l1", "i1"), items.getPendingItems().map { it.localId }.toSet())
            val note = items.getByLocalId("n1")!!
            assertEquals("body text", note.description)
            assertNull(note.note)
            assertEquals("desc", items.getByRemoteId("r1")!!.description)

            items.update(note.copy(note = "because"))
            assertEquals("because", items.getByLocalId("n1")!!.note)
        } finally {
            db.close()
        }
    }

    @Test
    fun `v3 to v4 adds null find columns and keeps every row`() = runTest {
        createV1()
        // Produce a real v3 file by running the shipped migrations without Room.
        FrameworkSQLiteOpenHelperFactory().create(
            SupportSQLiteOpenHelper.Configuration.builder(context)
                .name(dbName)
                .callback(object : SupportSQLiteOpenHelper.Callback(3) {
                    override fun onCreate(db: SupportSQLiteDatabase) = error("v1 file must exist")

                    override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) {
                        StratoDatabase.MIGRATION_1_2.migrate(db)
                        StratoDatabase.MIGRATION_2_3.migrate(db)
                        // A synced link that was saved on this phone with an automatic title.
                        db.execSQL("UPDATE capture_items SET titleIsAuto = 1, rev = 42 WHERE localId = 's1'")
                    }
                })
                .build()
        ).use { assertEquals(3, it.writableDatabase.version) }

        val db = Room.databaseBuilder(context, StratoDatabase::class.java, dbName)
            .addMigrations(StratoDatabase.MIGRATION_3_4)
            .allowMainThreadQueries()
            .build()
        try {
            val items = db.captureItemDao()
            assertEquals(setOf("n1", "l1", "i1"), items.getPendingItems().map { it.localId }.toSet())
            listOf("n1", "l1", "i1", "s1").forEach {
                val row = items.getByLocalId(it)!!
                assertNull(row.patternsCsv)
                assertNull(row.platform)
                assertNull(row.colorsCsv)
            }
            val synced = items.getByLocalId("s1")!!
            assertEquals("desc", synced.description)
            assertEquals(42L, synced.rev)
            assertEquals(false, synced.titleIsAuto)
            assertEquals("a pending row still gets its title scraped", true, items.getByLocalId("l1")!!.titleIsAuto)
            assertEquals("Research", db.collectionDao().getAll().single().name)

            // An empty list stays distinct from "not set".
            items.update(synced.copy(patternsCsv = "", platform = "none"))
            assertEquals("", items.getByLocalId("s1")!!.patternsCsv)
            assertNull(items.getByLocalId("s1")!!.colorsCsv)
        } finally {
            db.close()
        }
    }
}
