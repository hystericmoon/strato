package app.strato.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [CollectionEntity::class, CaptureItemEntity::class],
    version = 1,
    exportSchema = false
)
abstract class StratoDatabase : RoomDatabase() {
    abstract fun collectionDao(): CollectionDao
    abstract fun captureItemDao(): CaptureItemDao

    companion object {
        @Volatile
        private var INSTANCE: StratoDatabase? = null

        // File name keeps its pre-rename value ("clipvault_offline.db") for data continuity.
        fun getInstance(context: Context): StratoDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    StratoDatabase::class.java,
                    "clipvault_offline.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
