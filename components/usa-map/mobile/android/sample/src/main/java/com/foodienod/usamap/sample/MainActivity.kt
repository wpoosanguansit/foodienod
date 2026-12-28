package com.foodienod.usamap.sample

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.foodienod.usamap.core.UsaDataLoader
import com.foodienod.usamap.ui.FoodienodUsaMap

/** Small host app that loads the bundled USA data and shows the map and boards. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val loaded = UsaDataLoader.loadFromAssets(applicationContext)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    when (loaded) {
                        is arrow.core.Either.Left -> androidx.compose.material3.Text(
                            "USA data error: ${loaded.value.message}",
                        )
                        is arrow.core.Either.Right -> FoodienodUsaMap(
                            data = loaded.value,
                            relayBaseUrl = "http://10.0.2.2:4173",
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
            }
        }
    }
}
