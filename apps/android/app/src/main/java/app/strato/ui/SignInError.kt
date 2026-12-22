package app.strato.ui

import androidx.annotation.StringRes
import app.strato.R
import app.strato.data.remote.SupabaseApiException
import app.strato.data.remote.SupabaseConfigException
import java.io.IOException

/** Why a sign-in failed, in terms the person signing in can act on. */
enum class SignInError(@StringRes val messageRes: Int) {
    NETWORK(R.string.sign_in_error_network),
    CREDENTIALS(R.string.sign_in_error_credentials),
    EMAIL_NOT_CONFIRMED(R.string.sign_in_error_email_not_confirmed),
    RATE_LIMITED(R.string.sign_in_error_rate_limited),
    APP_SETUP(R.string.sign_in_error_app_setup),
    UNKNOWN(R.string.sign_in_error_unknown)
}

fun signInErrorFor(error: Throwable): SignInError = when (error) {
    is SupabaseConfigException -> SignInError.APP_SETUP
    // Extends IOException, so it has to be matched first.
    is SupabaseApiException -> {
        // Older Supabase Auth versions send a message but no error_code.
        val legacyMessage = error.message.takeIf { error.statusCode == 400 && error.errorCode == null }
        when {
            error.errorCode == "invalid_credentials" || legacyMessage == "Invalid login credentials" ->
                SignInError.CREDENTIALS
            error.errorCode == "email_not_confirmed" || legacyMessage == "Email not confirmed" ->
                SignInError.EMAIL_NOT_CONFIRMED
            error.statusCode == 429 -> SignInError.RATE_LIMITED
            else -> SignInError.UNKNOWN
        }
    }
    is IOException -> SignInError.NETWORK
    else -> SignInError.UNKNOWN
}
