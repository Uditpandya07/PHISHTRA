package com.phishguard.scanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class RustBridgeUserRulesTest {

    @Test
    fun parseUserRulesReport_parsesAppliedAndSkipped() {
        val report = RustBridge.parseUserRulesReport("""{"applied":2,"skipped":[0,3]}""")
        assertEquals(RustBridge.UserRulesReport(applied = 2, skipped = listOf(0, 3)), report)
    }

    @Test
    fun parseUserRulesReport_parsesEmptySkipped() {
        val report = RustBridge.parseUserRulesReport("""{"applied":0,"skipped":[]}""")
        assertEquals(RustBridge.UserRulesReport(applied = 0, skipped = emptyList()), report)
    }

    @Test
    fun parseUserRulesReport_returnsNullOnErrorPayloadOrMalformedJson() {
        assertNull(RustBridge.parseUserRulesReport("""{"error":"invalid JSON","error_type":"InputInvalid"}"""))
        assertNull(RustBridge.parseUserRulesReport("not json"))
    }
}
