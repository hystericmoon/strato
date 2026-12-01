package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [CollectionEntity::class, CaptureItemEntity::class],
    version = 1,
    exportSchema = false
)
abstract class ClipVaultDatabase : RoomDatabase() {
    abstract fun collectionDao(): CollectionDao
    abstract fun captureItemDao(): CaptureItemDao

    companion object {
        @Volatile
        private var INSTANCE: ClipVaultDatabase? = null

        fun getInstance(context: Context): ClipVaultDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    ClipVaultDatabase::class.java,
                    "clipvault_offline.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
