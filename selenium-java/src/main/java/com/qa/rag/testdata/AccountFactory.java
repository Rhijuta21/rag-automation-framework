package com.qa.rag.testdata;

public final class AccountFactory {

    private static int counter = 0;

    private AccountFactory() {}

    /** Genuine per-call randomness, not a restarting counter -- avoids colliding with a prior run's leftover state. */
    public static synchronized Account randomAccount() {
        counter++;
        return new Account("qa_user_" + System.currentTimeMillis() + "_" + counter, "QaUser123!");
    }

    public static synchronized String randomWorkspaceName() {
        counter++;
        return "QA Workspace " + System.currentTimeMillis() + "_" + counter;
    }
}
