/*
 * Runtime configuration for the Telegram integration.
 * Fill these three values after you create the bot / Mini App in @BotFather.
 * Everything keeps working with empty values (share falls back to the system share sheet / clipboard).
 */
window.ARCADE_CONFIG = {
  botUsername: 'SupersabeGame',     // REQUIRED: Telegram bot username without @; fill after BotFather setup.
  appShortName: 'play',
  apiUrl: '',
  useSendData: false,
  useInlineShare: false // Static sharing uses t.me/share/url; no inline bot backend is required.
};
