package net.naturecare.captain.installer.ring

import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import kotlin.concurrent.thread

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RingServerTest {
  private val stub = StubServer { 200 to """{"ok":true,"state":"open","now":1000,"until":9000}""" }
  private val server = RingServer(stub.url, "public-key", connect = 500, read = 500)
  private val phone = Phone("the-phone", "s".repeat(64), "the-binding")
  private val offer = RingOffer("the-order", 9000, 20000, "3055", "المزة", 15000, 30000, 2.0, 4, 6, 0)
  @After fun close() = stub.close()

  @Test fun saysTheAnswerInTheWordsOfTheServer() {
    server.say(Answer.ACCEPT, offer, phone); server.say(Answer.DECLINE, offer, phone); server.say(null, offer, phone)
    assertEquals(listOf("offer_accept", "offer_decline", "offer_ring"), stub.asked.map { it.getString("action") })
    stub.asked[0].run {
      assertEquals(listOf("the-phone", "s".repeat(64), "captain", "the-binding", "the-order"),
        listOf("installation_id", "secret", "app_scope", "binding_id", "order_id").map(::getString))
      assertEquals(9000L, getLong("until"))
    }
    assertEquals("public-key", stub.keys[0])
  }
  @Test fun hearsHowTheOfferStands() {
    stub.answer = { 200 to """{"ok":true,"state":"accepted","now":5000,"until":9000,"number":"3055","start":21000}""" }
    val reply = server.say(Answer.ACCEPT, offer, phone) as Reply.Stands
    assertEquals(listOf("accepted", 5000L, "3055", 21000L, null), reply.run { listOf(state, now, number, start, next) })
    assertTrue(reply.heard >= reply.asked)
    stub.answer = { 200 to """{"ok":true,"state":"declined","now":5000,"until":9000,"next":"office"}""" }
    assertEquals("office", (server.say(Answer.DECLINE, offer, phone) as Reply.Stands).next)
  }
  @Test fun knowsWhatWasNotRecorded() {
    for (code in listOf(400, 401, 404, 409, 429)) { stub.answer = { code to """{"ok":false,"state":"failed"}""" }
      assertEquals("$code", Reply.NotRecorded, server.say(Answer.ACCEPT, offer, phone)) }
    stub.answer = { 403 to """{"ok":false,"state":"refused"}""" }
    assertEquals(Reply.Refused, server.say(Answer.ACCEPT, offer, phone))
    stub.answer = { 403 to "<html>" }
    assertEquals("somebody else's refusal is not the server's word about him", Reply.NotRecorded, server.say(Answer.ACCEPT, offer, phone))
  }
  @Test fun doesNotGuessWhenNoReplyComes() {
    for (code in listOf(500, 502, 503)) { stub.answer = { code to "" }; assertEquals("$code", Reply.Silent, server.say(Answer.ACCEPT, offer, phone)) }
    stub.answer = { null }; assertEquals("hung up", Reply.Silent, server.say(Answer.ACCEPT, offer, phone))
    stub.answer = { Thread.sleep(900); 200 to "{}" }; assertEquals("too late", Reply.Silent, server.say(Answer.ACCEPT, offer, phone))
    stub.answer = { 200 to "not json" }; assertEquals("nonsense", Reply.Silent, server.say(Answer.ACCEPT, offer, phone))
    stub.answer = { 200 to """{"ok":true}""" }; assertEquals("no state", Reply.Silent, server.say(Answer.ACCEPT, offer, phone))
  }
  @Test fun knowsWhatNeverLeftThePhone() {
    val closed = ServerSocket(0).run { close(); localPort }
    assertEquals(Reply.NotSent, RingServer("http://127.0.0.1:$closed/", "k", 300, 300).say(Answer.ACCEPT, offer, phone))
    assertEquals(Reply.NotSent, RingServer("http://no-such-host.invalid/", "k", 300, 300).say(Answer.ACCEPT, offer, phone))
  }
  /** Seen on a phone (31 December 2026): the network lost everything for four seconds just as he answered, as when it looks for another station. The one
   *  try waited for its way longer than the app goes on trying, so he read that he has no connection when the network was already back. */
  @Test fun aNetworkThatLosesWhatIsSentLeavesTimeForAnotherTry() {
    val deaf = ServerSocket(0, 1); val waiting = mutableListOf<Socket>()
    try { repeat(8) { waiting += Socket().apply { connect(deaf.localSocketAddress, 200) } } } catch (_: SocketTimeoutException) { } // from here on it answers nobody
    val began = System.nanoTime()
    assertEquals(Reply.NotSent, RingServer("http://127.0.0.1:${deaf.localPort}/", "k").say(Answer.ACCEPT, offer, phone))
    val took = (System.nanoTime() - began) / 1_000_000
    assertTrue("a try of $took ms, and three of them in ${Ringer.NO_WAY} ms", 2 * took + Ringer.AGAIN < Ringer.NO_WAY)
    (waiting + deaf).forEach { it.close() }
  }
  /** Seen on a phone (29 December 2026): the network was gone, his answer went out on the connection that the ring's own report had left open,
   *  and nobody could tell him that it had never arrived. */
  @Test fun everyAnswerOpensAConnectionOfItsOwn() {
    val listens = ServerSocket(0); val held = mutableListOf<Socket>()
    thread {
      val caller = listens.accept().also { held += it }
      val reader = caller.getInputStream().bufferedReader()
      val asked = generateSequence { reader.readLine()?.takeIf(String::isNotEmpty) }.drop(1).associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
      repeat(asked.getValue("content-length").toInt()) { reader.read() }
      listens.close() // from here on nobody listens, and the first connection stays open
      val body = """{"ok":true,"state":"open","now":1000}"""
      caller.getOutputStream().run { write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: ${asked["connection"] ?: "keep-alive"}\r\n\r\n$body".toByteArray()); flush() }
    }
    val server = RingServer("http://127.0.0.1:${listens.localPort}/", "k", 500, 500)
    assertEquals("open", (server.say(null, offer, phone) as Reply.Stands).state)
    assertEquals(Reply.NotSent, server.say(Answer.ACCEPT, offer, phone))
    held.forEach(Socket::close)
  }
  @Test fun aPhoneWithoutAnAccountAsksNobody() {
    assertEquals(Reply.Refused, server.say(Answer.ACCEPT, offer, Phone("the-phone", "", "")))
    assertTrue(stub.asked.isEmpty())
  }
}
