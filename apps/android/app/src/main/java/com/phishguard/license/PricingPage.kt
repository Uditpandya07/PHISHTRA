package com.phishguard.license

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast

/** Where licenses are sold. The website needs the "#": without it, the page is not found. */
const val PRICING_URL = "https://phishtra.amplify.app/#/pricing"

/** Opens the pricing page in the browser. Shows its address if the phone has no browser. */
fun openPricingPage(context: Context) {
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(PRICING_URL)))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(context, "No browser found. Buy a license at $PRICING_URL", Toast.LENGTH_LONG).show()
    }
}
