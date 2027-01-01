package io.openfolk.nativeplugin;

import android.app.Activity;
import com.google.android.play.agesignals.AgeSignalsAccessRequest;
import com.google.android.play.agesignals.AgeSignalsManager;
import com.google.android.play.agesignals.AgeSignalsRequest;
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.ApplicableAgeFeature;
import java.util.concurrent.Executor;

/**
 * Whether the user is an adult, from Google Play. The age is asked for only where Play reports the duty to (California,
 * AB 1043): without it the law forbids asking. The bounds do not leave this class.
 */
final class AgeSignal {

    interface Answer {
        /** verify: the user has to confirm the age in the Play Store first. */
        void known(boolean required, String bracket, boolean verify);

        /** Not known whether the duty applies: no Play Store, no network, app not installed from Play. */
        void failed();
    }

    private AgeSignal() {}

    static void ask(AgeSignalsManager ages, Activity activity, Executor executor, Answer answer) {
        ages.getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
            .addOnFailureListener(executor, e -> answer.failed())
            .addOnSuccessListener(executor, result -> {
                if (result.features().contains(ApplicableAgeFeature.MANDATORY_SHARING)) access(ages, activity, executor, answer);
                else answer.known(false, "unknown", false);
            });
    }

    private static void access(AgeSignalsManager ages, Activity activity, Executor executor, Answer answer) {
        ages.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
            .addOnFailureListener(executor, e -> answer.known(true, "unknown", false))
            .addOnSuccessListener(executor, result -> {
                Integer status = result.ageSignalsStatus();
                if (status != null && status == AgeSignalsStatus.SHARED) check(ages, executor, answer);
                else answer.known(true, "unknown", status != null && status == AgeSignalsStatus.VERIFICATION_REQUIRED);
            });
    }

    private static void check(AgeSignalsManager ages, Executor executor, Answer answer) {
        ages.checkAgeSignals(AgeSignalsRequest.builder().build())
            .addOnFailureListener(executor, e -> answer.known(true, "unknown", false))
            .addOnSuccessListener(executor, result -> answer.known(true, bracket(result.ageLower(), result.ageUpper()), false));
    }

    /** Both bounds are inclusive; without bounds Play shares no age. */
    static String bracket(Integer lower, Integer upper) {
        if (lower != null && lower >= 18) return "adult";
        if (upper != null && upper < 18) return "minor";
        return "unknown";
    }
}
