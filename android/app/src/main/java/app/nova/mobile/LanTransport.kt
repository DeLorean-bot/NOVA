package app.nova.mobile

import android.util.Base64
import org.json.JSONObject
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket

internal class LanTransport {
    fun execute(message: String): String {
        val request = JSONObject(message)
        val id = request.getInt("id")
        val response = JSONObject().put("id", id)
        return try {
            val host = request.getString("host")
            require(isPrivateIpv4(host))
            val packet = Base64.decode(request.getString("packet"), Base64.NO_WRAP)
            require(packet.size in 29..maxBytes)
            val reply = Socket().use { socket ->
                socket.connect(InetSocketAddress(host, 45841), 3500)
                socket.soTimeout = 7000
                val output = DataOutputStream(socket.getOutputStream())
                output.writeInt(packet.size)
                output.write(packet)
                output.flush()
                val input = DataInputStream(socket.getInputStream())
                val length = input.readInt()
                require(length in 29..maxBytes)
                ByteArray(length).also(input::readFully)
            }
            response.put("packet", Base64.encodeToString(reply, Base64.NO_WRAP)).toString()
        } catch (_: Exception) {
            response.put("error", true).toString()
        }
    }

    private fun isPrivateIpv4(host: String): Boolean {
        val parts = host.split('.').map { it.toIntOrNull() }
        if (parts.size != 4 || parts.any { it == null || it !in 0..255 }) return false
        val (a, b) = parts
        return a == 10 || a == 192 && b == 168 || a == 172 && b in 16..31
    }

    companion object {
        const val maxBytes = 8 * 1024 * 1024
    }
}
