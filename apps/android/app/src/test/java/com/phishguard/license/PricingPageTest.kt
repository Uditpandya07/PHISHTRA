package com.phishguard.license

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE)
class PricingPageTest {

    private class Phone(private val hasBrowser: Boolean) :
        ContextWrapper(ApplicationProvider.getApplicationContext<Context>()) {
        val opened = mutableListOf<Intent>()

        override fun startActivity(intent: Intent) {
            if (!hasBrowser) throw ActivityNotFoundException()
            opened.add(intent)
        }
    }

    @Test
    fun `test pricing page opens in the browser`() {
        val phone = Phone(hasBrowser = true)

        openPricingPage(phone)

        val intent = phone.opened.single()
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals("https://phishtra.amplify.app/#/pricing", intent.dataString)
    }

    @Test
    fun `test phone without a browser shows the address`() {
        openPricingPage(Phone(hasBrowser = false))

        assertTrue(ShadowToast.getTextOfLatestToast().contains(PRICING_URL))
    }
}
