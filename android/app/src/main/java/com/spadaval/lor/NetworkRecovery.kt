package com.spadaval.lor

/** Default-network callbacks and the delayed recovery run on the same handler. */
internal class NetworkRecovery<N>(private val cancel: () -> Unit, private val schedule: () -> Unit) {
    private var current: N? = null
    private var usable = false

    fun available(network: N) {
        if (network == current) return
        cancel()
        current = network
        usable = false
    }

    fun capabilities(network: N, validated: Boolean) {
        if (network != current || validated == usable) return
        usable = validated
        if (usable) schedule() else cancel()
    }

    fun lost(network: N) {
        if (network != current) return
        cancel()
        current = null
        usable = false
    }
}
