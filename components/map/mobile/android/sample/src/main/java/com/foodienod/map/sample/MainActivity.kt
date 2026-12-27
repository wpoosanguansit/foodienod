package com.foodienod.map.sample

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import com.foodienod.map.core.MapDataLoader
import com.foodienod.map.ui.FoodienodCarMap

/** Small host app that shows the Foodienod live car map. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val data = MapDataLoader.loadFromAssets(applicationContext).fold(
            { error -> error("Map data: $error") },
            { it },
        )
        setContent {
            MaterialTheme {
                FoodienodCarMap(data = data, modifier = Modifier.fillMaxSize())
            }
        }
    }
}
