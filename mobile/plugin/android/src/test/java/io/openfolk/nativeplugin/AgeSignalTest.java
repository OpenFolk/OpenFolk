package io.openfolk.nativeplugin;

import static org.junit.Assert.assertEquals;

import android.app.Activity;
import com.google.android.play.agesignals.AgeSignalsAccessResult;
import com.google.android.play.agesignals.AgeSignalsException;
import com.google.android.play.agesignals.AgeSignalsResult;
import com.google.android.play.agesignals.ApplicableAgeFeaturesResult;
import com.google.android.play.agesignals.model.AgeSignalsErrorCode;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.ApplicableAgeFeature;
import com.google.android.play.agesignals.testing.FakeAgeSignalsManager;
import java.util.Collections;
import org.junit.Test;

public class AgeSignalTest {

    private final FakeAgeSignalsManager play = new FakeAgeSignalsManager();

    private String ask() {
        String[] got = { "no answer" };
        AgeSignal.ask(play, new Activity(), Runnable::run, new AgeSignal.Answer() {
            @Override
            public void known(boolean required, String bracket, boolean verify) {
                got[0] = (required ? "required " : "free ") + bracket + (verify ? " verify" : "");
            }

            @Override
            public void failed() {
                got[0] = "failed";
            }
        });
        return got[0];
    }

    private void duty() {
        play.setNextApplicableAgeFeaturesResult(
            ApplicableAgeFeaturesResult.builder().setFeatures(Collections.singleton(ApplicableAgeFeature.MANDATORY_SHARING)).build());
    }

    private void access(int status) {
        play.setNextAgeSignalsAccessResult(AgeSignalsAccessResult.builder().setAgeSignalsStatus(status).build());
    }

    private String shared(Integer lower, Integer upper) {
        duty();
        access(AgeSignalsStatus.SHARED);
        play.setNextAgeSignalsResult(AgeSignalsResult.builder().setAgeLower(lower).setAgeUpper(upper).build());
        return ask();
    }

    @Test
    public void withoutDutyNobodyIsAsked() {
        play.setNextApplicableAgeFeaturesResult(ApplicableAgeFeaturesResult.builder().setFeatures(Collections.emptySet()).build());
        // would answer "under 18" if it were asked
        access(AgeSignalsStatus.SHARED);
        play.setNextAgeSignalsResult(AgeSignalsResult.builder().setAgeLower(13).setAgeUpper(15).build());
        assertEquals("free unknown", ask());
    }

    @Test
    public void ranges() {
        assertEquals("required adult", shared(18, null));
        assertEquals("required minor", shared(0, 12));
        assertEquals("required minor", shared(13, 15));
        assertEquals("required minor", shared(16, 17));
        assertEquals("required unknown", shared(null, null));
        assertEquals("required unknown", shared(16, null));
    }

    @Test
    public void notShared() {
        duty();
        access(AgeSignalsStatus.NOT_SHARED);
        assertEquals("required unknown", ask());
        duty();
        access(AgeSignalsStatus.VERIFICATION_REQUIRED);
        assertEquals("required unknown verify", ask());
    }

    @Test
    public void errors() {
        play.setNextApplicableAgeFeaturesException(new AgeSignalsException(AgeSignalsErrorCode.APP_NOT_OWNED));
        assertEquals("failed", ask());
        duty();
        play.setNextRequestAgeSignalsAccessException(new AgeSignalsException(AgeSignalsErrorCode.NETWORK_ERROR));
        assertEquals("required unknown", ask());
        duty();
        access(AgeSignalsStatus.SHARED);
        play.setNextAgeSignalsException(new AgeSignalsException(AgeSignalsErrorCode.NETWORK_ERROR));
        assertEquals("required unknown", ask());
    }
}
