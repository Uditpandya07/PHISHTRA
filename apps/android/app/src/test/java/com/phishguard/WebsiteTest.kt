package com.phishguard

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
class WebsiteTest {

    private class Phone(private val hasBrowser: Boolean) :
        ContextWrapper(ApplicationProvider.getApplicationContext<Context>()) {
        val opened = mutableListOf<Intent>()

        override fun startActivity(intent: Intent) {
            if (!hasBrowser) throw ActivityNotFoundException()
            opened.add(intent)
        }
    }

    @Test
    fun `test pages open in the browser`() {
        val phone = Phone(hasBrowser = true)

        openWebsite(phone, PRICING_URL)
        openWebsite(phone, PRIVACY_URL)

        assertTrue(phone.opened.all { it.action == Intent.ACTION_VIEW })
        assertEquals(
            listOf("https://phishtra.amplify.app/#/pricing", "https://phishtra.amplify.app/#/privacy"),
            phone.opened.map { it.dataString }
        )
    }

    @Test
    fun `test phone without a browser shows the address`() {
        openWebsite(Phone(hasBrowser = false), PRICING_URL)

        assertTrue(ShadowToast.getTextOfLatestToast().contains(PRICING_URL))
    }
}
