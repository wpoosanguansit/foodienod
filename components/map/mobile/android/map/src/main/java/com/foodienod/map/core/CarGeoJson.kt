package com.foodienod.map.core

import java.util.Locale

/** Builds one GeoJSON FeatureCollection for all cars, with speed-band properties. */
object CarGeoJson {
    fun build(simulation: CarSimulation, selectedIndex: Int): String {
        val contract = simulation.contract
        val builder = StringBuilder(170_000)
        builder.append("{\"type\":\"FeatureCollection\",\"features\":[")
        for (index in 0 until simulation.carCount) {
            if (index > 0) builder.append(',')
            val band = simulation.bands[index]
            val selected = index == selectedIndex
            builder.append("{\"type\":\"Feature\",\"id\":\"")
                .append(simulation.ids[index])
                .append("\",\"properties\":{\"id\":\"")
                .append(simulation.ids[index])
                .append("\",\"band\":\"")
                .append(band.property)
                .append("\",\"selected\":")
                .append(selected)
                .append(",\"heading\":")
                .append(String.format(Locale.US, "%.1f", simulation.headings[index].toDouble()))
                .append("},\"geometry\":{\"type\":\"Point\",\"coordinates\":[")
                .append(String.format(Locale.US, "%.6f", simulation.lngs[index]))
                .append(',')
                .append(String.format(Locale.US, "%.6f", simulation.lats[index]))
                .append("]}}")
        }
        builder.append("]}")
        return builder.toString()
    }

    /** GeoJSON for the selected driver's self-reported destination, or an empty collection. */
    fun buildDestination(destination: Destination?): String {
        if (destination == null) return "{\"type\":\"FeatureCollection\",\"features\":[]}"
        val name = destination.name.replace("\\", "\\\\").replace("\"", "\\\"")
        return "{\"type\":\"FeatureCollection\",\"features\":[{\"type\":\"Feature\",\"properties\":{\"name\":\"" +
            name +
            "\"},\"geometry\":{\"type\":\"Point\",\"coordinates\":[" +
            String.format(Locale.US, "%.6f", destination.longitude) + "," +
            String.format(Locale.US, "%.6f", destination.latitude) +
            "]}}]}"
    }

    /** Color for a car index from the shared palette. */
    fun colorFor(simulation: CarSimulation, index: Int, selectedIndex: Int): String {
        if (index == selectedIndex) return simulation.contract.colors.selected
        return when (simulation.bands[index]) {
            SpeedBand.FAST -> simulation.contract.colors.fast
            SpeedBand.MEDIUM -> simulation.contract.colors.medium
            SpeedBand.SLOW -> simulation.contract.colors.slow
        }
    }
}
