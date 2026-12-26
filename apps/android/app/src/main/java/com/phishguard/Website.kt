package com.phishguard

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast

/** The website needs the "#" in the addresses of its pages: without it, they are not found. */
private const val WEBSITE_URL = "https://phishtra.amplify.app/#"

/** Where licenses are sold. */
const val PRICING_URL = "$WEBSITE_URL/pricing"

const val PRIVACY_URL = "$WEBSITE_URL/privacy"

/** Opens a page of the website in the browser. Shows its address if the phone has no browser. */
fun openWebsite(context: Context, url: String) {
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(context, "No browser found. The address is $url", Toast.LENGTH_LONG).show()
    }
}
