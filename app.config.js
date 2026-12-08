/**
 * Expo config that extends app.json.
 *
 * The Google Sign-In config plugin needs the reversed iOS client ID
 * ("com.googleusercontent.apps.<iOS client id>") so the iOS SDK can receive the
 * sign-in result. Keep that value in GOOGLE_IOS_URL_SCHEME rather than in
 * app.json; Android works from the Web client ID alone.
 */
const GOOGLE_SIGN_IN_PLUGIN = '@react-native-google-signin/google-signin';
const IOS_SCHEME_PLACEHOLDER = 'com.googleusercontent.apps.REPLACE_WITH_IOS_CLIENT_ID';

module.exports = ({ config }) => {
  const iosUrlScheme = (
    process.env.GOOGLE_IOS_URL_SCHEME ||
    config.extra?.googleIosUrlScheme ||
    IOS_SCHEME_PLACEHOLDER
  ).trim();

  const plugins = (config.plugins || []).map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    if (name !== GOOGLE_SIGN_IN_PLUGIN) return plugin;

    const existing = Array.isArray(plugin) ? plugin[1] || {} : {};
    if (existing.iosUrlScheme) return plugin;
    return [GOOGLE_SIGN_IN_PLUGIN, { ...existing, iosUrlScheme }];
  });

  return { ...config, plugins };
};
