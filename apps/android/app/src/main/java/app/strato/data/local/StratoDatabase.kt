package app.strato.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [CollectionEntity::class, CaptureItemEntity::class],
    version = 4,
    exportSchema = false
)
abstract class StratoDatabase : RoomDatabase() {
    abstract fun collectionDao(): CollectionDao
    abstract fun captureItemDao(): CaptureItemDao

    companion object {
        /** File name keeps its pre-rename value ("clipvault_offline.db") for data continuity. */
        const val DB_FILE_NAME = "clipvault_offline.db"

        /**
         * v1 -> v2: align with the Supabase schema (see supabase/migrations/20261218000000_init.sql).
         *
         * Tables are rebuilt (create new, copy, drop, rename) instead of ALTER ... RENAME COLUMN,
         * which needs SQLite 3.25 (API 30) while minSdk is 24. Unsynced captures are preserved:
         *  - content -> description
         *  - storagePath -> mediaPath (an already-uploaded image is not uploaded twice)
         *  - remoteImageUrl was the *public* storage URL for images: dropped for rows that have a
         *    storagePath, kept as imageUrl for rows that don't
         *  - SYNCING/FAILED rows go back to PENDING: old failures were mostly caused by the
         *    mismatched schema and deserve a retry
         *  - rev = 0 everywhere, so the first sync pulls everything and upserts by remoteId
         */
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE `collections_new` (
                        `id` TEXT NOT NULL,
                        `parentId` TEXT,
                        `name` TEXT NOT NULL,
                        `color` TEXT,
                        `icon` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `rev` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    INSERT INTO `collections_new` (id, parentId, name, color, icon, createdAt, updatedAt, rev)
                    SELECT id, NULL, name, color, icon, updatedAt, updatedAt, 0 FROM `collections`
                    """.trimIndent()
                )
                db.execSQL("DROP TABLE `collections`")
                db.execSQL("ALTER TABLE `collections_new` RENAME TO `collections`")

                db.execSQL(
                    """
                    CREATE TABLE `capture_items_new` (
                        `localId` TEXT NOT NULL,
                        `remoteId` TEXT,
                        `userId` TEXT,
                        `type` TEXT NOT NULL,
                        `title` TEXT,
                        `titleIsAuto` INTEGER NOT NULL,
                        `url` TEXT,
                        `description` TEXT,
                        `localImagePath` TEXT,
                        `imageUrl` TEXT,
                        `mediaPath` TEXT,
                        `collectionId` TEXT,
                        `tagsCsv` TEXT NOT NULL,
                        `isFavorite` INTEGER NOT NULL,
                        `source` TEXT,
                        `syncStatus` TEXT NOT NULL,
                        `lastError` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `rev` INTEGER NOT NULL,
                        PRIMARY KEY(`localId`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    INSERT INTO `capture_items_new` (
                        localId, remoteId, userId, type, title, titleIsAuto, url, description,
                        localImagePath, imageUrl, mediaPath, collectionId, tagsCsv, isFavorite,
                        source, syncStatus, lastError, createdAt, updatedAt, rev
                    )
                    SELECT
                        localId, remoteId, userId, type, title,
                        CASE WHEN type = 'link' AND syncStatus != 'SYNCED' THEN 1 ELSE 0 END,
                        url, content,
                        localImagePath,
                        CASE WHEN storagePath IS NULL THEN remoteImageUrl ELSE NULL END,
                        storagePath,
                        collectionId, tagsCsv, 0,
                        CASE WHEN remoteId IS NULL THEN 'android' ELSE NULL END,
                        CASE WHEN syncStatus IN ('SYNCING', 'FAILED') THEN 'PENDING' ELSE syncStatus END,
                        CASE WHEN syncStatus IN ('SYNCING', 'FAILED') THEN NULL ELSE lastError END,
                        createdAt, updatedAt, 0
                    FROM `capture_items`
                    """.trimIndent()
                )
                db.execSQL("DROP TABLE `capture_items`")
                db.execSQL("ALTER TABLE `capture_items_new` RENAME TO `capture_items`")
                db.execSQL("CREATE UNIQUE INDEX `index_capture_items_remoteId` ON `capture_items` (`remoteId`)")
                db.execSQL("CREATE INDEX `index_capture_items_syncStatus` ON `capture_items` (`syncStatus`)")
                db.execSQL("CREATE INDEX `index_capture_items_collectionId` ON `capture_items` (`collectionId`)")
                db.execSQL("CREATE INDEX `index_capture_items_createdAt` ON `capture_items` (`createdAt`)")
            }
        }

        /** v2 -> v3: add items.note. Existing rows, including unsynced captures, are untouched. */
        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `capture_items` ADD COLUMN `note` TEXT")
            }
        }

        /**
         * v3 -> v4: add items.patterns, platform and colors. Also, a synced row's title is no longer
         * marked as derived: from now on that mark means the server has no title for it.
         */
        val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `capture_items` ADD COLUMN `patternsCsv` TEXT")
                db.execSQL("ALTER TABLE `capture_items` ADD COLUMN `platform` TEXT")
                db.execSQL("ALTER TABLE `capture_items` ADD COLUMN `colorsCsv` TEXT")
                db.execSQL("UPDATE `capture_items` SET titleIsAuto = 0 WHERE syncStatus = 'SYNCED'")
            }
        }

        @Volatile
        private var INSTANCE: StratoDatabase? = null

        fun getInstance(context: Context): StratoDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    StratoDatabase::class.java,
                    DB_FILE_NAME
                ).addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4).build().also { INSTANCE = it }
            }
        }
    }
}
