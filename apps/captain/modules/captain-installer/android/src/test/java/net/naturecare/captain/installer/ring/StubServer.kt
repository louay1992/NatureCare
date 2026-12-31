package net.naturecare.captain.installer.ring

import org.json.JSONObject
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/** The native-device function as the phone sees it: it reads one request at a time and says what [answer] tells it to, or hangs up on null. */
class StubServer(var answer: (JSONObject) -> Pair<Int, String>?) : AutoCloseable {
  private val socket = ServerSocket(0, 20, InetAddress.getLoopbackAddress())
  val url = "http://127.0.0.1:${socket.localPort}/functions/v1/native-device"
  val asked = CopyOnWriteArrayList<JSONObject>()
  val keys = CopyOnWriteArrayList<String>()
  init { thread(isDaemon = true) { while (!socket.isClosed) try { serve(socket.accept()) } catch (_: Exception) { } } }
  private fun serve(client: Socket) = client.use {
    val input = it.getInputStream().buffered()
    fun line(): String { val s = StringBuilder(); while (true) { val c = input.read(); if (c < 0 || c == 10) return s.toString().trimEnd('\r'); s.append(c.toChar()) } }
    line(); var length = 0
    while (true) { val header = line(); if (header.isEmpty()) break
      if (header.startsWith("content-length:", true)) length = header.substringAfter(':').trim().toInt()
      if (header.startsWith("apikey:", true)) keys += header.substringAfter(':').trim() }
    val body = ByteArray(length); var read = 0; while (read < length) read += input.read(body, read, length - read)
    val request = JSONObject(String(body, Charsets.UTF_8)); asked += request
    val (code, text) = answer(request) ?: return@use
    val bytes = text.toByteArray(Charsets.UTF_8)
    it.getOutputStream().run { write("HTTP/1.1 $code X\r\ncontent-type: application/json\r\ncontent-length: ${bytes.size}\r\nconnection: close\r\n\r\n".toByteArray()); write(bytes); flush() }
  }
  override fun close() = socket.close()
}
