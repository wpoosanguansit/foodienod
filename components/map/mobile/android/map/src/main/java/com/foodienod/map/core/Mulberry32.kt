package com.foodienod.map.core

/** mulberry32 PRNG from the shared map contract. */
class Mulberry32(seed: Int) {
    private var state: Int = seed

    fun next(): Double {
        state += 0x6D2B79F5
        var t = state
        t = (t xor (t ushr 15)) * (t or 1)
        t = t xor (t + (t xor (t ushr 7)) * (t or 61))
        val unsigned = (t xor (t ushr 14)).toUInt().toLong()
        return unsigned.toDouble() / 4_294_967_296.0
    }
}
