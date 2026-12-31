package ch.duartesantos.opengym;

/** Built with VITE_TIPS=1: tips through Google Play Billing (docs/TIPS.md). */
final class TipsBuild {
    private TipsBuild() {}

    static void register(MainActivity activity) {
        activity.registerFlavorPlugin(TipsPlugin.class);
    }
}
