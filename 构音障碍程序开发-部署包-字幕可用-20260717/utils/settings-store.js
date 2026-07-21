const SETTINGS_KEY = 'resonanceDay1Settings';

const DEFAULT_SETTINGS = {
  fontSize: 'large',
  captionMode: 'sentence',
  highContrast: false,
  demoMode: true,
};

function getSettings() {
  try {
    const value = wx.getStorageSync(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(value || {}) };
  } catch (err) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  wx.setStorageSync(SETTINGS_KEY, { ...DEFAULT_SETTINGS, ...(settings || {}) });
}

module.exports = { DEFAULT_SETTINGS, getSettings, saveSettings };
